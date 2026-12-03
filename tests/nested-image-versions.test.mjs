import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const source = readFileSync(new URL('../frontend.js', import.meta.url), 'utf8');
const m = runInNewContext(source.split('// src/frontend.ts')[0] + '\n({normalizeLayout,variantFamilies,matchingVariant,familyResolutionOrder,planAddonChoice})');
const copy = structuredClone;
function fixture() {
  const ids=['adult','teen','child','vicAdult','vicTeen','vicChild','bunnyAdult','bunnyTeen','bunnyChild','catAdult','catTeen','catChild','maid','ribbon'];
  const addons=ids.map(id=>({id,enabled:false,avatar_image_id:'image:'+id}));
  const raw={groups:[{id:'Adults',name:'Adult',addonIds:['adult']},{id:'Teens',name:'Teen',addonIds:['teen']},{id:'Children',name:'Child',addonIds:['child']},{id:'Avatars',name:'Avatars',addonIds:ids.slice(3)}],variants:{}};
  for(const group of raw.groups.slice(0,3))group.selectionSet='Age';
  for(const age of ['Adult','Teen','Child'])for(const [prefix,family]of[['vic','Victorian'],['bunny','Bunny'],['cat','Cat']])raw.variants[prefix+age]={family,when:'group:'+{Adult:'Adults',Teen:'Teens',Child:'Children'}[age]};
  const add=(id,parent,trigger,image=true)=>{
    addons.push({id,enabled:false,content:'',...(image?{avatar_image_id:'image:'+id}:{})});
    raw.variants[id]={family:'__avatar_version__:'+id,when:'addon:'+parent,also:[trigger],automatic:true,parentId:parent,name:id};
    raw.groups[3].addonIds.push(id);
  };
  add('adultVicBunny','vicAdult','family:bunny');add('teenVicBunny','vicTeen','family:bunny');add('childVicBunny','vicChild','family:bunny');
  add('adultVicCat','vicAdult','family:cat');add('adultVicBunnyMaid','adultVicBunny','addon:maid');
  add('adultVicBunnyMaidRibbon','adultVicBunnyMaid','addon:ribbon');
  const layout=()=>m.normalizeLayout(raw,addons.map(a=>a.id));
  const plan=(states,chosen=['victorian','bunny'],order=['adult'],action={reconcile:true})=>copy(m.planAddonChoice(layout(),addons,states,order,chosen,action));
  const photo=p=>[...p.order].reverse().find(id=>p.states[id]&&addons.find(a=>a.id===id)?.avatar_image_id);
  return{addons,raw,add,layout,plan,photo};
}
test('Adult Victorian + Bunny selects its exact image-only branch without extra manual choices',()=>{
  const f=fixture(),p=f.plan({adult:true});
  assert.equal(p.states.vicAdult,true);assert.equal(p.states.bunnyAdult,true);assert.equal(p.states.adultVicBunny,true);
  assert.equal(p.states.teenVicBunny,false);assert.equal(p.states.childVicBunny,false);assert.equal(f.photo(p),'adultVicBunny');
  assert.deepEqual(p.families,['victorian','bunny']);
});
test('switching age changes the Victorian parent, species text, and branch image together',()=>{
  const f=fixture(),adult=f.plan({adult:true});
  const teen=f.plan(adult.states,adult.families,adult.order,{addonId:'teen'});
  assert.equal(teen.states.adult,false);assert.equal(teen.states.vicAdult,false);assert.equal(teen.states.bunnyAdult,false);assert.equal(teen.states.adultVicBunny,false);
  assert.equal(teen.states.vicTeen,true);assert.equal(teen.states.bunnyTeen,true);assert.equal(f.photo(teen),'teenVicBunny');
  const child=f.plan(teen.states,teen.families,teen.order,{addonId:'child'});assert.equal(f.photo(child),'childVicBunny');
});
test('sub-sub-versions continue to another level and require every parent condition',()=>{
  const f=fixture(),p=f.plan({adult:true,maid:true,ribbon:true});
  assert.equal(p.states.adultVicBunnyMaid,true);assert.equal(p.states.adultVicBunnyMaidRibbon,true);assert.equal(f.photo(p),'adultVicBunnyMaidRibbon');
  const off=f.plan(p.states,p.families,p.order,{addonId:'maid'});
  assert.equal(off.states.adultVicBunnyMaid,false);assert.equal(off.states.adultVicBunnyMaidRibbon,false);assert.equal(f.photo(off),'adultVicBunny');
});
test('a configured version without an image inherits the Victorian parent instead of the ordinary bunny image',()=>{
  const f=fixture();delete f.addons.find(a=>a.id==='adultVicBunny').avatar_image_id;
  const p=f.plan({adult:true});assert.equal(p.states.adultVicBunny,true);assert.equal(f.photo(p),'vicAdult');
});
test('a Victorian base image remains when the selected extra has no matching branch',()=>{
  const f=fixture();delete f.raw.variants.adultVicCat;
  const p=f.plan({adult:true},['victorian','cat']);assert.equal(p.states.catAdult,true);assert.equal(f.photo(p),'vicAdult');
});
test('turning a parent choice off disables all descendants while preserving independent species content',()=>{
  const f=fixture(),p=f.plan({adult:true,maid:true,ribbon:true}),off=f.plan(p.states,p.families,p.order,{family:'Victorian'});
  assert.equal(off.states.vicAdult,false);assert.equal(off.states.adultVicBunny,false);assert.equal(off.states.adultVicBunnyMaid,false);assert.equal(off.states.adultVicBunnyMaidRibbon,false);assert.equal(off.states.bunnyAdult,true);
});
test('switching species replaces the matching Victorian branch',()=>{
  const f=fixture(),p=f.plan({adult:true}),withoutBunny=f.plan(p.states,p.families,p.order,{family:'Bunny'}),cat=f.plan(withoutBunny.states,withoutBunny.families,withoutBunny.order,{family:'Cat'});
  assert.equal(cat.states.adultVicBunny,false);assert.equal(cat.states.adultVicCat,true);assert.equal(f.photo(cat),'adultVicCat');
});
test('deeper matching manual versions take priority over an age-only fallback',()=>{
  const f=fixture();f.addons.push({id:'specialCat',enabled:false});f.raw.variants.specialCat={family:'Cat',when:'addon:vicAdult'};
  const p=f.plan({adult:true},['victorian','cat']);assert.equal(p.states.specialCat,true);assert.equal(p.states.catAdult,false);
});
test('sibling image ties remain stable across automatic refreshes',()=>{
  const f=fixture();f.add('adultVicMaid','vicAdult','addon:maid');
  const first=f.plan({adult:true,maid:true},['victorian','bunny'],['adult','maid']);
  const next=f.plan(first.states,first.families,first.order);assert.equal(f.photo(next),f.photo(first));assert.deepEqual(next.order,first.order);
});
test('cycles fail closed and never activate either cyclic version',()=>{
  const f=fixture();f.add('cycleA','cycleB','addon:maid');f.add('cycleB','cycleA','addon:maid');
  const p=f.plan({adult:true,maid:true,cycleA:true,cycleB:true});assert.equal(p.states.cycleA,false);assert.equal(p.states.cycleB,false);
  assert.ok(m.familyResolutionOrder(f.layout(),m.variantFamilies(f.layout())).blocked.includes('__avatar_version__:cyclea'));
});
test('versions support twenty further nested levels without a fixed depth cap',()=>{
  const f=fixture();let parent='adultVicBunny';for(let i=1;i<=20;i++){const id='deep'+i;f.add(id,parent,'addon:maid');parent=id;}
  const p=f.plan({adult:true,maid:true});assert.equal(p.states.deep20,true);assert.equal(f.photo(p),'deep20');
});
test('a stale active parent from a different age cannot satisfy a nested rule',()=>{
  const f=fixture(),l=f.layout(),family=m.variantFamilies(l).find(f=>f.key==='__avatar_version__:adultvicbunny');
  assert.equal(m.matchingVariant(l,family,{teen:true,vicAdult:true,bunnyAdult:true}),null);
});


function groupFixture() {
  const ids = ['age11','age12','age13','age18','age21','cat','maid','preteenCat','adultCat','preteenCatMaid'];
  const addons = ids.map(id => ({ id, enabled: false, content: id.endsWith('Cat') || id==='preteenCatMaid' ? '' : id, avatar_image_id: 'image:'+id }));
  const raw = { groups: [
    { id:'preteen',name:'Preteen',selectionSet:'Age',addonIds:['age11','age12','age13','preteenCat','preteenCatMaid'] },
    { id:'adult',name:'Adult',selectionSet:'Age',addonIds:['age18','age21','adultCat'] },
    { id:'species',name:'Demihumans',addonIds:['cat','maid'] }
  ], variants: {
    preteenCat:{family:'__avatar_version__:preteenCat',when:'group:preteen',parentId:'group:preteen',also:['addon:cat'],automatic:true,name:'Preteen Cat'},
    adultCat:{family:'__avatar_version__:adultCat',when:'group:adult',parentId:'group:adult',also:['addon:cat'],automatic:true,name:'Adult Cat'},
    preteenCatMaid:{family:'__avatar_version__:preteenCatMaid',when:'addon:preteenCat',parentId:'preteenCat',also:['addon:maid'],automatic:true,name:'Preteen Cat Maid'}
  }};
  const plan=(states,action={reconcile:true},order=[])=>copy(m.planAddonChoice(m.normalizeLayout(raw,addons.map(a=>a.id)),addons,states,order,[],action));
  const photo=p=>[...p.order].reverse().find(id=>p.states[id]&&addons.find(a=>a.id===id)?.avatar_image_id);
  return {raw,addons,plan,photo};
}

test('one group-wide Cat image applies to every preteen age and changes to the adult group image',()=>{
  const f=groupFixture();
  for (const age of ['age11','age12','age13']) {
    const p=f.plan({[age]:true,cat:true});
    assert.equal(p.states.preteenCat,true);assert.equal(p.states.adultCat,false);assert.equal(f.photo(p),'preteenCat');
    const adult=f.plan(p.states,{addonId:'age18'},p.order);
    assert.equal(adult.states[age],false);assert.equal(adult.states.preteenCat,false);assert.equal(adult.states.adultCat,true);assert.equal(f.photo(adult),'adultCat');
  }
});

test('turning off Cat restores the age image and group-wide image versions do not add text',()=>{
  const f=groupFixture(),p=f.plan({age12:true,cat:true}),off=f.plan(p.states,{addonId:'cat'},p.order);
  assert.equal(off.states.preteenCat,false);assert.equal(f.photo(off),'age12');
  assert.equal(f.addons.find(a=>a.id==='preteenCat').content,'');
});

test('ages added later inherit a group version without copying its rule or image',()=>{
  const f=groupFixture();f.addons.push({id:'newAge',enabled:false,avatar_image_id:'new-age-image'});f.raw.groups[0].addonIds.push('newAge');
  const p=f.plan({newAge:true,cat:true});assert.equal(p.states.preteenCat,true);assert.equal(f.photo(p),'preteenCat');
});

test('group-wide versions support further nested images and stable refreshes',()=>{
  const f=groupFixture(),p=f.plan({age13:true,cat:true,maid:true});assert.equal(f.photo(p),'preteenCatMaid');
  const again=f.plan(p.states,{reconcile:true},p.order);assert.deepEqual(again,p);
  const off=f.plan(p.states,{addonId:'maid'},p.order);assert.equal(off.states.preteenCatMaid,false);assert.equal(f.photo(off),'preteenCat');
});

test('imageless group versions inherit the selected age image instead of the generic Cat image',()=>{
  const f=groupFixture();delete f.addons.find(a=>a.id==='preteenCat').avatar_image_id;
  const p=f.plan({age11:true,cat:true});assert.equal(p.states.preteenCat,true);assert.equal(f.photo(p),'age11');
});

test('a deleted or empty age group cannot be satisfied by its image-only helper',()=>{
  const f=groupFixture();f.raw.groups[0].addonIds=['preteenCat','preteenCatMaid'];
  const p=f.plan({age12:true,cat:true,preteenCat:true});assert.equal(p.states.preteenCat,false);assert.equal(p.states.preteenCatMaid,false);
  f.raw.groups=f.raw.groups.filter(g=>g.id!=='preteen');assert.equal(f.plan({age12:true,cat:true}).states.preteenCat,false);
});

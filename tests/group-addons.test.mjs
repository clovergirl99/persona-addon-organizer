import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const source = readFileSync(new URL('../frontend.js', import.meta.url), 'utf8');
const model = runInNewContext(source.split('// src/frontend.ts')[0] + '\n({normalizeLayout,planAddonChoice,orderGroupTextAddons})');
const ids = ['age18','age25','teen','baseAdult','baseTeen','shared','trait','image','conditional'];
const addons = ids.map(id => ({id,enabled:false,...(['age18','age25'].includes(id)?{avatar_image_id:'adult-avatar'}:id==='baseAdult'?{avatar_image_id:'helper-avatar'}:{})}));
const raw = () => ({groups:[
  {id:'adult',name:'Adult',selectionSet:'Age',addonIds:['age18','age25'],baseAddonId:'baseAdult',avatar:{image_id:'adult-avatar',avatar_crop_image_id:null}},
  {id:'teenGroup',name:'Teen',selectionSet:'Age',addonIds:['teen'],baseAddonId:'baseTeen'},
  {id:'traits',name:'Traits',addonIds:['trait']}
]});
const layout = value => structuredClone(model.normalizeLayout(value || raw(),ids));
const plan = (l,previous,action) => structuredClone(model.planAddonChoice(l,addons,previous.states||{},previous.order||[],previous.families,action,previous.groupAddons));

test('normalization keeps group add-ons and avatars, while pruning deleted or conditional targets',()=>{
  const r=raw();r.groups[1].baseAddonId='missing';r.groups[2].baseAddonId='conditional';r.variants={conditional:{family:'Species',when:'group:adult'}};
  const l=layout(r);assert.equal(l.groups[0].baseAddonId,'baseAdult');assert.equal(l.groups[0].avatar.image_id,'adult-avatar');assert.equal(l.groups[1].baseAddonId,undefined);assert.equal(l.groups[2].baseAddonId,undefined);
});
test('choosing any main member enables its group add-on without changing unrelated choices',()=>{
  const p=plan(layout(),{states:{trait:true}},{addonId:'age18'});
  assert.equal(p.states.baseAdult,true);assert.equal(p.states.age18,true);assert.equal(p.states.trait,true);assert.deepEqual(p.groupAddons,{baseAdult:{enabledBefore:false}});
});
test('changing within a group keeps the shared add-on, changing age group replaces it',()=>{
  const l=layout(),a=plan(l,{}, {addonId:'age18'}),b=plan(l,a,{addonId:'age25'}),c=plan(l,b,{addonId:'teen'});
  assert.equal(b.states.baseAdult,true);assert.equal(b.states.age18,false);assert.equal(b.states.age25,true);
  assert.equal(c.states.baseAdult,false);assert.equal(c.states.baseTeen,true);assert.deepEqual(c.groupAddons,{baseTeen:{enabledBefore:false}});
});
test('last main choice off disables its automatic group add-on',()=>{
  const l=layout(),on=plan(l,{}, {addonId:'age18'}),off=plan(l,on,{addonId:'age18'});
  assert.equal(off.states.baseAdult,false);assert.deepEqual(off.groupAddons,{});
});
test('nonexclusive groups keep shared content until every main choice is off',()=>{
  const r=raw();delete r.groups[0].selectionSet;const l=layout(r);
  const a=plan(l,{}, {addonId:'age18'}),b=plan(l,a,{addonId:'age25'}),c=plan(l,b,{addonId:'age18'}),d=plan(l,c,{addonId:'age25'});
  assert.equal(c.states.baseAdult,true);assert.equal(d.states.baseAdult,false);
});
test('a group add-on inside its own group cannot keep itself on',()=>{
  const r=raw();r.groups[0].addonIds.push('baseAdult');const l=layout(r),on=plan(l,{}, {addonId:'age18'}),off=plan(l,on,{addonId:'age18'});
  assert.equal(off.states.baseAdult,false);assert.deepEqual(plan(l,off,{reconcile:true}),off);
});
test('manually enabled content remains on after its automatic group stops',()=>{
  const r=raw();r.groups[0].addonIds.push('baseAdult');const l=layout(r),on=plan(l,{states:{baseAdult:true}},{addonId:'age18'}),off=plan(l,on,{addonId:'age18'});
  assert.equal(on.groupAddons.baseAdult.enabledBefore,true);assert.equal(off.states.baseAdult,true);assert.deepEqual(off.groupAddons,{});
});
test('several groups can share one add-on without duplicate content or premature disabling',()=>{
  const r=raw();delete r.groups[0].selectionSet;delete r.groups[1].selectionSet;r.groups[0].baseAddonId=r.groups[1].baseAddonId='shared';const l=layout(r);
  const a=plan(l,{}, {addonId:'age18'}),b=plan(l,a,{addonId:'teen'}),c=plan(l,b,{addonId:'age18'}),d=plan(l,c,{addonId:'teen'});
  assert.equal(c.states.shared,true);assert.equal(c.order.filter(id=>id==='shared').length,1);assert.equal(d.states.shared,false);
});
test('removing or changing an assignment cleans up its old automatic state',()=>{
  const l=layout(),on=plan(l,{}, {addonId:'age18'});delete l.groups[0].baseAddonId;const clear=plan(l,on,{reconcile:true});
  assert.equal(clear.states.baseAdult,false);assert.equal(clear.states.age18,true);l.groups[0].baseAddonId='shared';const changed=plan(l,on,{reconcile:true});
  assert.equal(changed.states.baseAdult,false);assert.equal(changed.states.shared,true);
});
test('deleting the group restores prior helper state without deleting unrelated add-ons',()=>{
  const l=layout(),on=plan(l,{states:{trait:true}},{addonId:'age18'});l.groups=l.groups.filter(g=>g.id!=='adult');const p=plan(l,on,{reconcile:true});
  assert.equal(p.states.baseAdult,false);assert.equal(p.states.trait,true);assert.equal(p.states.age18,true);
});
test('automatic helpers do not chain into or latch another group',()=>{
  const r=raw();r.groups[2].addonIds=['baseAdult'];r.groups[2].baseAddonId='shared';const l=layout(r),p=plan(l,{}, {addonId:'age18'});
  assert.equal(p.states.baseAdult,true);assert.equal(p.states.shared,false);assert.deepEqual(plan(l,p,{reconcile:true}),p);
});
test('group avatars retain priority over a helper that also has an avatar',()=>{
  const p=plan(layout(),{}, {addonId:'age18'});
  assert.ok(p.order.indexOf('baseAdult')<p.order.indexOf('age18'));assert.equal(p.order.filter(id=>p.states[id]&&addons.find(a=>a.id===id)?.avatar_image_id).at(-1),'age18');
});
test('a helper follows conditional main members, but not image-only subversions',()=>{
  const r=raw();r.groups[2].addonIds=['conditional','image'];r.groups[2].baseAddonId='shared';r.variants={conditional:{family:'Cat',when:'group:adult'},image:{family:'__image',when:'group:adult',automatic:true,parentId:'group:adult'}};
  const l=layout(r),age=plan(l,{}, {addonId:'age18'});assert.equal(age.states.image,true);assert.equal(age.states.shared,false);
  const cat=plan(l,age,{family:'Cat'});assert.equal(cat.states.conditional,true);assert.equal(cat.states.shared,true);
});
test('managed content cannot be manually disabled while its group requires it',()=>{
  const l=layout(),on=plan(l,{}, {addonId:'age18'});assert.throws(()=>plan(l,on,{addonId:'baseAdult'}),/follows an active group/);
  const manual=plan(l,{states:{}},{addonId:'baseAdult'});assert.equal(manual.states.baseAdult,true);assert.deepEqual(manual.groupAddons,{});
});
test('repeated reconciliation is stable and does not accumulate helper order entries',()=>{
  const l=layout();let p=plan(l,{}, {addonId:'age18'}),expected=structuredClone(p);for(let i=0;i<15;i++)p=plan(l,p,{reconcile:true});assert.deepEqual(p,expected);
});
test('tag automation updates a helper baseline instead of being overwritten by the old manual value',()=>{
  const l=layout(),a=plan(l,{states:{baseAdult:true}},{addonId:'age18'}),b=plan(l,a,{reconcile:true,baselineOverrides:{baseAdult:false}}),off=plan(l,b,{addonId:'age18'});
  assert.equal(b.states.baseAdult,true);assert.equal(b.groupAddons.baseAdult.enabledBefore,false);assert.equal(off.states.baseAdult,false);
});
test('group text normalization preserves line breaks, hides its managed record, and clears blank content',()=>{
  const r=raw();r.groups[0].text='Shared text.\n\n{{user}}';r.groups[0].textAddonId='baseAdult';r.groups[0].addonIds.push('baseAdult');const l=layout(r);
  assert.equal(l.groups[0].text,'Shared text.\n\n{{user}}');assert.equal(l.groups[0].baseAddonId,'baseAdult');assert.equal(l.groups[0].addonIds.includes('baseAdult'),false);assert.equal(l.ungroupedOrder.includes('baseAdult'),false);
  r.groups[0].text='';assert.equal(layout(r).groups[0].baseAddonId,undefined);
});
test('group text and its choices form a block ahead of unrelated add-ons',()=>{
  const r=raw();r.groups[0].text='Group';r.groups[0].textAddonId='baseAdult';const l=layout(r),rows=[{id:'age18',content:'age',sort_order:-50,enabled:true},{id:'baseAdult',content:'Group',sort_order:9,enabled:false,outlet_name:'old'},{id:'trait',content:'trait',sort_order:0}];
  const ordered=structuredClone(model.orderGroupTextAddons(l,rows));assert.deepEqual([...ordered].sort((a,b)=>a.sort_order-b.sort_order).map(a=>a.id),['baseAdult','age18','trait']);assert.equal(ordered[1].outlet_name,'');assert.equal(ordered[0].content,rows[0].content);assert.equal(ordered[2].content,rows[2].content);
});
test('earlier unrelated sort orders cannot separate the group text from its selected choice',()=>{
  const r=raw();r.groups[0].text='Shared';r.groups[0].textAddonId='baseAdult';const l=layout(r);
  const rows=[{id:'trait',sort_order:-100,content:'Other A',enabled:true},{id:'shared',sort_order:-90,content:'Other B',enabled:true},{id:'baseAdult',sort_order:0,content:'Shared',enabled:true},{id:'age18',sort_order:10,content:'18',enabled:false},{id:'age25',sort_order:20,content:'25',enabled:true}];
  const ordered=structuredClone(model.orderGroupTextAddons(l,rows));const text=ordered.filter(a=>a.enabled).sort((a,b)=>a.sort_order-b.sort_order).map(a=>a.content).join('\n');assert.equal(text,'Shared\n25\nOther A\nOther B');
  assert.deepEqual(structuredClone(model.orderGroupTextAddons(l,ordered)),ordered,'repeated repairs are stable');
});
test('several groups each keep their own text and choices together before unrelated content',()=>{
  const r=raw();r.groups[0].text='Adult base';r.groups[0].textAddonId='baseAdult';r.groups[1].text='Teen base';r.groups[1].textAddonId='baseTeen';const l=layout(r);
  const rows=['trait','teen','age18','baseTeen','baseAdult'].map((id,i)=>({id,content:id,enabled:true,sort_order:i}));
  const ordered=structuredClone(model.orderGroupTextAddons(l,rows));assert.deepEqual([...ordered].sort((a,b)=>a.sort_order-b.sort_order).map(a=>a.id),['baseAdult','age18','baseTeen','teen','trait']);
});

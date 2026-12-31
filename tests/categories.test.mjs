import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { parseHTML } = createRequire(import.meta.url)('linkedom');
const frontend = readFileSync(new URL('../frontend.js', import.meta.url), 'utf8');
const labels = ['Young adult', 'Shy', 'Uniform', 'Extra', 'Loose'];
const base = () => ({ version: 1, personas: { p: {
  categories: [{ id: 'main', name: 'Main' }, { id: 'appearance', name: 'Appearance' }],
  groups: [
    { id: 'ages', name: 'Ages', addonIds: ['a'], categoryId: 'main' },
    { id: 'traits', name: 'Personality', addonIds: ['b'], categoryId: 'main' },
    { id: 'clothes', name: 'Clothes', addonIds: ['c'], categoryId: 'appearance' },
    { id: 'extra', name: 'Extras', addonIds: ['d'], categoryId: '' }
  ], ungroupedOrder: ['e'], tagRules: {}, collapsedGroupIds: [], collapsedCategoryIds: []
} } });
async function harness(initial = base()) {
  const { document, window } = parseHTML('<html><body><div role="dialog"><div id="editor" class="_body_test"></div></div><div id="popover"><div class="_addonPopoverHeader_test">Persona Add-Ons</div></div></body></html>');
  // Linkedom has only a select getter; supply the browser setter used by the app.
  Object.defineProperty(window.HTMLSelectElement.prototype, 'value', {
    get() { return this.querySelector('option[selected]')?.value ?? this.querySelector('option')?.value ?? ''; },
    set(value) { for (const option of this.querySelectorAll('option')) { if (option.value === value) option.setAttribute('selected', ''); else option.removeAttribute('selected'); } }
  });
  const editor = document.getElementById('editor'), popover = document.getElementById('popover');
  labels.forEach((label, index) => {
    const card = document.createElement('div'); card.className = '_addonCard_test';
    const input = document.createElement('input'); input.className = '_addonLabelInput_test'; input.value = label; card.append(input); editor.append(card);
    const row = document.createElement('button'); row.className = '_popRowBtn_test'; row.dataset.addon = 'abcde'[index];
    const main = document.createElement('span'); main.className = '_personaMain_test'; const name = document.createElement('span'); name.textContent = label; main.append(name); row.append(main); popover.append(row);
  });
  let server = structuredClone(initial);
  let uuidCalls = 0;
  const ctx = { dom: {
    addStyle: () => () => {},
    inject(target, html, position) { const host = document.createElement('div'); host.dataset.spindleExt = 'persona_addon_organizer'; host.innerHTML = html; target.insertAdjacentElement(position, host); return host; },
    uninject: element => element.remove()
  }, uuid: { v4: () => `00000000-0000-4000-8000-${String(++uuidCalls).padStart(12, '0')}` }, ui: { showConfirm: async () => ({ confirmed: true }) } };
  const context = { document, window, console, structuredClone, requestAnimationFrame: () => {}, CustomEvent: window.CustomEvent,
    crypto: new Proxy({}, { get() { throw new Error('Browser crypto is unavailable on this HTTP/LAN host'); } }),
    fetch: async (path, options = {}) => {
      let value;
      if (path.includes('personaAddonOrganizer')) { if (options.method === 'PUT') server = JSON.parse(options.body).value; value = { value: server }; }
      else if (path.startsWith('/api/v1/personas')) value = [{ id: 'p', name: 'Test', metadata: { addons: labels.map((label, index) => ({ id: 'abcde'[index], label })) } }];
      else if (path.includes('/settings/')) value = { value: '' };
      else value = [];
      return { ok: true, json: async () => structuredClone(value) };
    }
  };
  let source = frontend.replace('  const observer = new MutationObserver(queueScan);', '  globalThis.api = { refreshData, mountEditor, mountChatPopover, layoutFor, mutateLayout, settings: () => structuredClone(settings), saved: () => saveChain }; return;\n  const observer = new MutationObserver(queueScan);');
  source = source.replace(/export\s*\{\s*setup\s*\};?\s*$/, '');
  context.ctx = ctx; runInNewContext(source + '\nsetup(ctx);', context);
  const api = context.api; await api.refreshData();
  const click = element => { assert.ok(element, 'control exists'); element.dispatchEvent(new window.Event('click', { bubbles: true, cancelable: true })); };
  const change = (element, value) => { element.value = value; element.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const shown = () => [...popover.querySelectorAll('button[data-addon]')].filter(row => !row.classList.contains('pao-category-hidden') && !row.classList.contains('pao-collapsed-item')).map(row => row.dataset.addon);
  const chip = text => [...popover.querySelectorAll('.pao-category-chip')].find(button => button.textContent.startsWith(text + ' ('));
  return { api, editor, popover, document, window, click, change, shown, chip, server: () => server };
}

test('toolbar chips filter categories and All restores every add-on', async () => {
  const h = await harness(); h.api.mountChatPopover(h.popover);
  assert.deepEqual([...h.popover.querySelectorAll('.pao-category-chip')].map(item => item.textContent), ['All (5)', 'Main (2)', 'Appearance (1)', 'Uncategorized (2)']);
  assert.deepEqual(h.shown(), ['a', 'b', 'c', 'd', 'e']);
  h.click(h.chip('Main')); assert.deepEqual(h.shown(), ['a', 'b']);
  assert.equal(h.chip('Main').getAttribute('aria-pressed'), 'true');
  h.click(h.chip('Uncategorized')); assert.deepEqual(h.shown(), ['d', 'e']);
  h.click(h.chip('All')); assert.deepEqual(h.shown(), ['a', 'b', 'c', 'd', 'e']);
});

test('library navigation inspects one native card without rewriting layout or reparenting it', async () => {
  const h = await harness(); h.api.mountEditor(h.editor);
  const before = JSON.stringify(h.server()), native = h.editor.querySelector('[data-pao-addon-id="a"]'), parent = native.parentElement;
  const libraryButton = name => [...h.editor.querySelectorAll('.pao-library-nav button')].find(node => node.querySelector('.pao-library-nav-label')?.textContent === name);
  assert.equal(h.editor.querySelectorAll('.pao-library-nav').length, 1);
  h.click(libraryButton('▸ Main')); h.click(libraryButton('Ages'));
  assert.ok(h.editor.querySelector('.pao-library-inspector .pao-group-text'));
  assert.equal(h.editor.querySelector('.pao-library-inspector strong').textContent,'Ages');
  h.click([...h.editor.querySelectorAll('.pao-library-choice')].find(node => node.textContent.includes('Young adult')));
  assert.equal(native.parentElement, parent); assert.equal(native.dataset.paoLibraryCard, 'true');
  assert.equal(h.editor.querySelectorAll('[data-pao-library-card="true"]').length,1);
  h.click([...h.editor.querySelectorAll('.pao-library-bar button')].find(node=>node.textContent==='Organize'));
  assert.equal(h.editor.querySelector('.pao-library-management').classList.contains('pao-library-hidden'),false);
  await h.api.saved(); assert.equal(JSON.stringify(h.server()),before,'browsing and tabs are presentation-only');
});

test('compact category selector retains filtering and keeps bulk controls behind its options menu', async () => {
  const h=await harness(); h.api.mountChatPopover(h.popover);
  const select=()=>h.popover.querySelector('.pao-compact-controls select');
  h.change(select(),'appearance'); assert.deepEqual(h.shown(),['c']);
  assert.equal(select().value,'appearance');
  const menu=h.popover.querySelector('.pao-compact-menu');assert.equal(menu.hidden,true);
  h.click(h.popover.querySelector('[aria-label="Picker options"]'));assert.equal(menu.hidden,false);
  assert.ok(menu.querySelector('[aria-label="Expand all groups"]'));
});
test('category collapse hides its groups and rows and survives rebuilding the native menu', async () => {
  const h = await harness(); h.api.mountChatPopover(h.popover);
  h.click([...h.popover.querySelectorAll('.pao-chat-category')].find(item => item.textContent.includes('Main')));
  assert.deepEqual(h.shown(), ['c', 'd', 'e']);
  h.api.mountChatPopover(h.popover);
  assert.deepEqual(h.shown(), ['c', 'd', 'e']);
  assert.equal(h.popover.querySelectorAll('.pao-category-filters').length, 1);
  assert.equal([...h.popover.querySelectorAll('.pao-chat-group')].find(item => item.textContent.includes('Ages')).closest('[data-spindle-ext]').classList.contains('pao-category-hidden'), true);
  h.click([...h.popover.querySelectorAll('.pao-chat-category')].find(item => item.textContent.includes('Main')));
  assert.deepEqual(h.shown(), ['a', 'b', 'c', 'd', 'e']);
});
test('group collapse remains independent from the parent category and filter', async () => {
  const h = await harness(); h.api.mountChatPopover(h.popover);
  h.click([...h.popover.querySelectorAll('.pao-chat-group')].find(item => item.textContent.includes('Ages')));
  h.click(h.chip('Appearance')); assert.deepEqual(h.shown(), ['c']);
  h.click(h.chip('Main')); assert.deepEqual(h.shown(), ['b']);
  h.api.mountChatPopover(h.popover); assert.deepEqual(h.shown(), ['b']);
});
test('legacy groups migrate intact under Uncategorized with no category bar until a category exists', async () => {
  const legacy = base(); delete legacy.personas.p.categories; delete legacy.personas.p.collapsedCategoryIds;
  for (const group of legacy.personas.p.groups) delete group.categoryId;
  const h = await harness(legacy); h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelector('.pao-category-filters'), null);
  assert.deepEqual(h.shown(), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(h.api.layoutFor('p').groups.length, 4);
});
test('editor creates categories and moves existing folders without moving or dropping their add-ons', async () => {
  const h = await harness(); h.api.mountEditor(h.editor);
  h.editor.querySelector('[aria-label="New category name"]').value = 'Story';
  h.click([...h.editor.querySelectorAll('.pao-category-manager button')].find(item => item.textContent === 'Add category'));
  const category = h.api.layoutFor('p').categories.find(item => item.name === 'Story'); assert.ok(category);
  assert.equal(category.id, 'category-00000000-0000-4000-8000-000000000001');
  h.change(h.editor.querySelector('[aria-label="Category for Ages"]'), category.id);
  assert.deepEqual(structuredClone(h.api.layoutFor('p').groups.find(item => item.id === 'ages').addonIds), ['a']);
  assert.equal(h.api.layoutFor('p').groups.find(item => item.id === 'ages').categoryId, category.id);
  h.api.mountChatPopover(h.popover); h.click(h.chip('Story')); assert.deepEqual(h.shown(), ['a']);
  await h.api.saved(); assert.equal(h.server().personas.p.groups.find(item => item.id === 'ages').categoryId, category.id);
});
test('deleting a category retains its groups, memberships and tag rules', async () => {
  const data = base(); data.personas.p.tagRules.a = ['School'];
  const h = await harness(data); h.api.mountEditor(h.editor);
  h.click(h.editor.querySelector('.pao-category-row .pao-btn-danger'));
  await Promise.resolve();
  const layout = h.api.layoutFor('p');
  assert.equal(layout.categories.some(item => item.id === 'main'), false);
  assert.equal(layout.groups.length, 4);
  assert.equal(layout.groups.find(item => item.id === 'ages').categoryId, '');
  assert.deepEqual(structuredClone(layout.tagRules.a), ['School']);
  h.api.mountChatPopover(h.popover); h.click(h.chip('Uncategorized')); assert.deepEqual(h.shown(), ['a', 'b', 'd', 'e']);
});
test('category names are rendered as text and removed categories do not leave a stale filter', async () => {
  const h = await harness(); h.api.mountEditor(h.editor);
  h.change(h.editor.querySelector('[aria-label="Category name"]'), '<img src=x onerror=alert(1)>');
  h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelector('img'), null);
  h.click(h.chip('<img src=x onerror=alert(1)>'));
  h.api.mutateLayout('p', draft => { draft.categories = draft.categories.filter(item => item.id !== 'main'); }, 'Deleted');
  h.api.mountChatPopover(h.popover);
  assert.equal(h.chip('All').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(h.shown(), ['a', 'b', 'c', 'd', 'e']);
});

test('new groups use the chosen category and category order is reflected in toolbar chips', async () => {
  const h = await harness(); h.api.mountEditor(h.editor);
  h.change(h.editor.querySelector('[aria-label="Category name"]'), 'Basics');
  h.click(h.editor.querySelector('.pao-category-row [aria-label="Move category down"]'));
  const input = h.editor.querySelector('.pao-add-group .pao-input'); input.value = 'New folder';
  h.editor.querySelector('[aria-label="New group category"]').value = 'appearance';
  h.click(h.editor.querySelector('.pao-add-group .pao-btn-primary'));
  const layout = h.api.layoutFor('p');
  assert.equal(layout.groups.at(-1).name, 'New folder');
  assert.equal(layout.groups.at(-1).id, 'group-00000000-0000-4000-8000-000000000001');
  assert.equal(layout.groups.at(-1).categoryId, 'appearance');
  h.api.mountChatPopover(h.popover);
  assert.deepEqual([...h.popover.querySelectorAll('.pao-category-chip')].slice(0, 3).map(item => item.textContent), ['All (5)', 'Appearance (1)', 'Basics (2)']);
});

export { harness };




test('collapse and expand all groups work in the picker and persist without changing add-ons', async () => {
  const h=await harness(); h.api.mountChatPopover(h.popover);
  h.click(h.popover.querySelector('[aria-label="Collapse all groups"]'));
  assert.deepEqual(h.shown(),[]);
  assert.equal(h.popover.querySelectorAll('.pao-chat-group[aria-expanded="false"]').length,5);
  await h.api.saved(); await h.api.refreshData();h.api.mountChatPopover(h.popover);
  assert.deepEqual(h.shown(),[]);
  h.click(h.popover.querySelector('[aria-label="Expand all groups"]'));
  assert.deepEqual(h.shown(),['a','b','c','d','e']);
  assert.deepEqual(structuredClone(h.api.layoutFor('p').collapsedGroupIds),[]);
});

test('editor bulk controls include Ungrouped and retain memberships and tag bindings', async () => {
  const h=await harness();h.api.mountEditor(h.editor);const before=structuredClone(h.api.layoutFor('p'));
  h.click(h.editor.querySelector('[aria-label="Collapse all groups"]'));
  assert.equal(h.editor.querySelectorAll('[class*="_addonCard_"].pao-collapsed-item').length,5);
  assert.ok(h.api.layoutFor('p').collapsedGroupIds.includes('__ungrouped__'));
  h.click(h.editor.querySelector('[aria-label="Expand all groups"]'));
  assert.equal(h.editor.querySelectorAll('[class*="_addonCard_"].pao-collapsed-item').length,0);
  assert.deepEqual(structuredClone(h.api.layoutFor('p').groups),before.groups);
  assert.deepEqual(structuredClone(h.api.layoutFor('p').tagRules),before.tagRules);
});


const withDirect = () => { const settings=base();settings.personas.p.addonCategories={e:'main'};return settings; };

test('direct category add-ons appear under their category without an extra group heading',async()=>{
  const h=await harness(withDirect());h.api.mountChatPopover(h.popover);
  assert.equal(h.chip('Main').textContent,'Main (3)');assert.equal(h.popover.querySelectorAll('.pao-chat-group').length,4);
  h.click(h.chip('Main'));assert.deepEqual(h.shown(),['a','b','e']);
  assert.equal(h.popover.querySelector('[data-addon="e"]').classList.contains('pao-chat-addon-nested'),false);
  h.click(h.chip('Appearance'));assert.deepEqual(h.shown(),['c']);
  h.click(h.chip('Uncategorized'));assert.deepEqual(h.shown(),['d']);
});

test('a category with only direct add-ons renders and collapses independently of groups',async()=>{
  const config=withDirect();config.personas.p.addonCategories.e='appearance';config.personas.p.groups=config.personas.p.groups.filter(g=>g.id!=='clothes');config.personas.p.addonCategories.c='appearance';
  const h=await harness(config);h.api.mountChatPopover(h.popover);h.click(h.chip('Appearance'));assert.deepEqual(h.shown(),['c','e']);
  assert.equal(h.popover.querySelectorAll('.pao-chat-group').length,0);
  assert.equal(h.popover.querySelectorAll('.pao-chat-category').length,0);
  h.click(h.chip('All'));
  const heading=()=>[...h.popover.querySelectorAll('.pao-chat-category')].find(button=>button.textContent.includes('Appearance'));
  h.click(heading());assert.deepEqual(h.shown(),['a','b','d']);
  h.click(heading());assert.deepEqual(h.shown(),['a','b','c','d','e']);
});

test('editor moves an add-on directly into a category and saves its placement',async()=>{
  const h=await harness();h.api.mountEditor(h.editor);
  const card=()=>h.editor.querySelector('[data-pao-addon-id="a"]');
  h.change(card().querySelector('.pao-addon-category'),'appearance');await h.api.saved();
  assert.equal(h.api.layoutFor('p').addonCategories.a,'appearance');assert.equal(h.api.layoutFor('p').groups[0].addonIds.includes('a'),false);
  assert.equal(card().querySelector('.pao-group-select').value,'');
  await h.api.refreshData();h.api.mountChatPopover(h.popover);h.click(h.chip('Appearance'));assert.deepEqual(h.shown(),['a','c']);
  assert.equal(h.editor.querySelectorAll('[data-pao-addon-id="a"]').length,1);
});

test('moving a direct add-on into a group clears its direct category and No group retains that group category',async()=>{
  const h=await harness(withDirect());h.api.mountEditor(h.editor);const card=()=>h.editor.querySelector('[data-pao-addon-id="e"]');
  h.change(card().querySelector('.pao-group-select'),'clothes');
  assert.equal(h.api.layoutFor('p').addonCategories.e,undefined);assert.ok(h.api.layoutFor('p').groups.find(g=>g.id==='clothes').addonIds.includes('e'));
  h.change(card().querySelector('.pao-group-select'),'');
  assert.equal(h.api.layoutFor('p').addonCategories.e,'appearance');assert.equal(card().querySelector('.pao-addon-category').value,'appearance');
});

test('deleting a category retains its direct add-ons under Uncategorized',async()=>{
  const h=await harness(withDirect());h.api.mutateLayout('p',draft=>{draft.categories=draft.categories.filter(c=>c.id!=='main');},'Delete category');
  assert.equal(h.api.layoutFor('p').addonCategories.e,undefined);assert.ok(h.api.layoutFor('p').ungroupedOrder.includes('e'));
  h.api.mountChatPopover(h.popover);h.click(h.chip('Uncategorized'));assert.ok(h.shown().includes('e'));
});

test('reordering direct category rows retains ungrouped add-ons in other categories',async()=>{
  const config=withDirect();config.personas.p.groups=[];config.personas.p.ungroupedOrder=['a','b','c','d','e'];config.personas.p.addonCategories={a:'main',c:'appearance',e:'main'};
  const h=await harness(config);h.api.mountEditor(h.editor);h.click(h.editor.querySelector('[data-pao-addon-id="e"] .pao-up'));
  assert.deepEqual(structuredClone(h.api.layoutFor('p').ungroupedOrder),['e','b','c','d','a']);
  assert.equal(new Set(h.api.layoutFor('p').ungroupedOrder).size,5);
});


test('direct category headings collapse their editor cards and remember the state',async()=>{
  const h=await harness(withDirect());h.api.mountEditor(h.editor);
  const toggle=()=>h.editor.querySelector('[aria-label="Toggle category Main"]');
  assert.equal(toggle().getAttribute('aria-expanded'),'false');
  h.click(h.editor.querySelector('[aria-label="Expand all groups"]'));
  assert.equal(toggle().getAttribute('aria-expanded'),'true');h.click(toggle());
  assert.equal(toggle().getAttribute('aria-expanded'),'false');
  assert.equal(h.editor.querySelector('[data-pao-addon-id="e"]').classList.contains('pao-collapsed-item'),true);
  assert.equal(h.editor.querySelector('[data-pao-addon-id="a"]').classList.contains('pao-collapsed-item'),false);
  await h.api.saved();assert.ok(h.server().personas.p.collapsedCategoryIds.includes('main'));
  await h.api.refreshData();h.api.mountEditor(h.editor);assert.equal(toggle().getAttribute('aria-expanded'),'false');
  h.click(toggle());assert.equal(toggle().getAttribute('aria-expanded'),'true');
  assert.equal(h.editor.querySelector('[data-pao-addon-id="e"]').classList.contains('pao-collapsed-item'),false);
  h.click(toggle());h.click(h.editor.querySelector('[aria-label="Expand all groups"]'));
  assert.equal(toggle().getAttribute('aria-expanded'),'true');
});


test('selecting a category hides its repeated heading and reveals previously collapsed content',async()=>{
  const config=withDirect();config.personas.p.collapsedCategoryIds=['main'];
  const h=await harness(config);h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelectorAll('.pao-chat-category').length,3);
  h.click(h.chip('Main'));assert.equal(h.popover.querySelectorAll('.pao-chat-category').length,0);
  assert.deepEqual(h.shown(),['a','b','e']);
  h.click(h.chip('All'));assert.equal(h.popover.querySelectorAll('.pao-chat-category').length,3);
  assert.deepEqual(h.shown(),['c','d']);
});


for (const grouped of [false,true]) test('alphabetical add-on display in editor and picker: '+(grouped?'inside a group':'directly in a category'),async()=>{
  const config=base();config.personas.p.groups=grouped?[{id:'all',name:'All items',categoryId:'main',addonIds:['a','b','c','d','e']}]:[];
  config.personas.p.ungroupedOrder=grouped?[]:['a','b','c','d','e'];
  if(!grouped)config.personas.p.addonCategories={a:'main',b:'main',c:'main',d:'main',e:'main'};
  const h=await harness(config);const before=structuredClone(h.api.layoutFor('p'));
  h.api.mountEditor(h.editor);
  const editorIds=[...h.editor.querySelectorAll('[data-pao-addon-id]')].sort((a,b)=>Number(a.style.order)-Number(b.style.order)).map(card=>card.dataset.paoAddonId);
  assert.deepEqual(editorIds,['d','e','b','c','a']);
  h.api.mountChatPopover(h.popover);h.click(h.chip('Main'));
  const buttons=[...h.popover.querySelectorAll('[data-addon]')].filter(row=>!row.classList.contains('pao-category-hidden'));
  assert.deepEqual(buttons.slice().sort((a,b)=>Number(a.style.order)-Number(b.style.order)).map(row=>row.dataset.addon),['d','e','b','c','a']);
  assert.deepEqual([...h.popover.querySelectorAll('[data-addon]')].map(row=>row.dataset.addon),['a','b','c','d','e']);
  assert.deepEqual(structuredClone(h.api.layoutFor('p').groups),before.groups);
  assert.deepEqual(structuredClone(h.api.layoutFor('p').ungroupedOrder),before.ungroupedOrder);
});

test('alphabetical labels use natural age ordering and retain same-name add-on identities',()=>{
  const model=runInNewContext(frontend.split('// src/frontend.ts')[0]+'\n({alphabeticalAddonIds})');
  const labels=new Map([['age10','Age 10'],['age2','Age 2'],['z','Zulu'],['a','Alpha'],['same2','Same'],['same1','Same']]);
  assert.deepEqual(structuredClone(model.alphabeticalAddonIds(['z','age10','same2','a','age2','same1'],labels)),['age2','age10','a','same2','same1','z']);
});

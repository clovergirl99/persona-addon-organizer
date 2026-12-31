import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
const source = readFileSync(new URL('../frontend.js', import.meta.url), 'utf8');
const model = runInNewContext(source.split('// src/frontend.ts')[0] + '\n({normalizeLayout,variantFamilies,matchingVariant,planAddonChoice})');
const ids = ['adult25', 'adult30', 'teen16', 'child8', 'catAdult', 'catTeen', 'catChild', 'shy'];
const rawLayout = () => ({ categories: [], groups: [
  { id: 'adult', name: 'Adult', addonIds: ['adult25', 'adult30'], selectionSet: 'Age' },
  { id: 'teen', name: 'Teen', addonIds: ['teen16'], selectionSet: 'Age' },
  { id: 'child', name: 'Child', addonIds: ['child8'], selectionSet: 'Age' },
  { id: 'species', name: 'Demihuman', addonIds: ['catAdult', 'catTeen', 'catChild'] },
  { id: 'personality', name: 'Personality', addonIds: ['shy'] },
], variants: {
  catAdult: { family: 'Cat demihuman', when: 'group:adult' },
  catTeen: { family: 'Cat demihuman', when: 'group:teen' },
  catChild: { family: 'Cat demihuman', when: 'group:child' },
} });
const layout = () => model.normalizeLayout(rawLayout(), ids);
const addons = () => ids.map(id => ({ id, enabled: false }));
const plan = (states, action, families, order = []) => structuredClone(model.planAddonChoice(layout(), addons(), states, order, families, action));

test('Adult + Cat selects only the adult version and keeps unrelated add-ons', () => {
  const p = plan({ adult25: true, shy: true }, { family: 'Cat demihuman' });
  assert.equal(p.states.catAdult, true); assert.equal(p.states.catTeen, false); assert.equal(p.states.catChild, false);
  assert.equal(p.states.adult25, true); assert.equal(p.states.shy, true); assert.equal(p.order.at(-1), 'catAdult');
});
test('changing age switches an already chosen Cat version', () => {
  const p = plan({ adult25: true, catAdult: true, shy: true }, { addonId: 'teen16' }, ['cat demihuman'], ['adult25', 'catAdult']);
  assert.equal(p.states.adult25, false); assert.equal(p.states.teen16, true); assert.equal(p.states.catAdult, false);
  assert.equal(p.states.catTeen, true); assert.equal(p.states.catChild, false); assert.equal(p.states.shy, true);
  assert.equal(p.order.at(-1), 'catTeen');
});
test('another adult age remains exclusive and keeps the adult-cat avatar last', () => {
  const p = plan({ adult25: true, catAdult: true }, { addonId: 'adult30' }, ['cat demihuman'], ['adult25', 'catAdult']);
  assert.equal(p.states.adult25, false); assert.equal(p.states.adult30, true); assert.equal(p.states.catAdult, true);
  assert.equal(p.order.at(-1), 'catAdult');
});
test('missing versions disable incompatible content and retain the pending choice', () => {
  const l = layout(); delete l.variants.catTeen;
  const p = structuredClone(model.planAddonChoice(l, addons(), { adult25: true, catAdult: true }, [], ['cat demihuman'], { addonId: 'teen16' }));
  assert.equal(p.states.catAdult, false); assert.equal(p.states.catChild, false); assert.deepEqual(p.families, ['cat demihuman']);
});
test('no age and ambiguous ages cannot activate a conditional choice', () => {
  assert.throws(() => plan({}, { family: 'Cat demihuman' }), /matching age/);
  assert.throws(() => plan({ adult25: true, child8: true }, { family: 'Cat demihuman' }), /matching age/);
});
test('turning Cat off prevents later age changes from reenabling it', () => {
  const off = plan({ adult25: true, catAdult: true }, { family: 'Cat demihuman' }, ['cat demihuman']);
  const p = plan(off.states, { addonId: 'child8' }, off.families, off.order);
  assert.equal(p.states.child8, true); assert.equal(p.states.catChild, false); assert.deepEqual(p.families, []);
});
test('a deleted context cannot silently select a different version', () => {
  const raw = rawLayout(); raw.groups = raw.groups.filter(g => g.id !== 'adult');
  const l = model.normalizeLayout(raw, ids);
  assert.equal(model.matchingVariant(l, model.variantFamilies(l)[0], { adult25: true }), null);
});
test('an exact age mapping overrides the broader adult-group mapping', () => {
  const l = layout(); l.variants.catChild.when = 'addon:adult30';
  assert.equal(model.matchingVariant(l, model.variantFamilies(l)[0], { adult30: true }), 'catChild');
});
test('normalization preserves group avatars while pruning deleted add-on versions', () => {
  const raw = rawLayout(); raw.groups[0].avatar = { image_id: 'adult-image', avatar_crop_image_id: 'crop' };
  const l = structuredClone(model.normalizeLayout(raw, ids.filter(id => id !== 'catChild')));
  assert.deepEqual(l.groups[0].avatar, raw.groups[0].avatar); assert.equal(l.groups[0].selectionSet, 'Age');
  assert.equal(l.variants.catChild, undefined);
});

async function harness({ catAvatar = true, bound = false, groupBase = false, layoutOverride } = {}) {
  const { document, window } = parseHTML('<html><body><div data-spindle-mount="chat_composer_above" data-spindle-scope="chat:chat-1:composer"></div><div role="dialog"><div class="_body_test" id="editor"></div></div><div id="popover"><div class="_addonPopoverHeader_test">Persona Add-Ons</div></div></body></html>');
  Object.defineProperty(window.HTMLSelectElement.prototype, 'value', {
    get() { return this.querySelector('option[selected]')?.value ?? this.querySelector('option')?.value ?? ''; },
    set(value) { for (const option of this.querySelectorAll('option')) option.toggleAttribute('selected', option.value === value); }
  });
  let persona = { id: 'p', name: 'Test', description: 'Main persona description.', metadata: { untouched: 'keep', addons: ids.filter(id => id !== 'catTeen').map(id => ({ id, label: id, content: 'text:' + id, enabled: false,
    ...(['adult25', 'adult30'].includes(id) ? { avatar_image_id: 'adult-image' } : id === 'catAdult' && catAvatar ? { avatar_image_id: 'adult-cat-image' } : {}) })), attached_global_addons: [{ id: 'catTeen', enabled: false, avatar_image_id: 'teen-cat-image' }] } };
  const globals = [{ id: 'catTeen', label: 'catTeen', content: 'teen cat' }];
  let settings = { version: 1, personas: { p: rawLayout() } }, failPatch = false, nextRead = false, heldRead;
  if (groupBase) settings.personas.p.groups[0].baseAddonId = 'shy';
  if (layoutOverride) settings.personas.p = structuredClone(layoutOverride);
  const chats = { 'chat-1': { id: 'chat-1', character_id: 'c', metadata: { custom_note: 'untouched', active_persona_id: 'p', persona_addon_states: { p: bound ? {} : { adult25: true }, other: { keep: true } }, persona_addon_toggle_order: { p: ['adult25'] } } }, 'chat-2': { id: 'chat-2', metadata: { active_persona_id: 'p' } } };
  const writes = [], avatars = [], requests = [], response = value => ({ ok: true, json: async () => structuredClone(value) });
  const editor = document.getElementById('editor'), popover = document.getElementById('popover');
  for (const id of ids) {
    const card = document.createElement('div'); card.className = id === 'catTeen' ? '_addonCardGlobal_test' : '_addonCard_test';
    if (id !== 'catTeen') { const input = document.createElement('input'); input.className = '_addonLabelInput_test'; input.value = id; card.append(input); }
    editor.append(card);
    if (id !== 'catTeen') {
      const content = document.createElement('textarea'); content.className = '_addonContent_test'; content.value = 'text:' + id; card.append(content);
      content.addEventListener('input', () => { persona.metadata.addons.find(a => a.id === id).content = content.value; });
    }
    const row = document.createElement('button'); row.className = '_popRowBtn_test'; row.dataset.addon = id;
    row.innerHTML = '<span class="_personaMain_test"><span>' + id + '</span></span>'; popover.append(row);
  }
  const add = document.createElement('button'); add.className = '_sectionAddBtn_test'; editor.append(add);
  add.onclick = () => {
    const addon = { id: 'group-text-' + persona.metadata.addons.length, label: '', content: '', enabled: true, sort_order: persona.metadata.addons.length }; persona.metadata.addons.push(addon);
    const card = document.createElement('div'); card.className = '_addonCard_test';
    const label = document.createElement('input'); label.className = '_addonLabelInput_test'; label.addEventListener('input', () => { persona.metadata.addons.find(a => a.id === addon.id).label = label.value; });
    const content = document.createElement('textarea'); content.className = '_addonContent_test'; content.addEventListener('input', () => { persona.metadata.addons.find(a => a.id === addon.id).content = content.value; });
    const toggle = document.createElement('button'); toggle.className = '_addonToggle_test _addonToggleActive_test'; toggle.onclick = () => { const row = persona.metadata.addons.find(a => a.id === addon.id); row.enabled = !row.enabled; toggle.classList.toggle('_addonToggleActive_test', row.enabled); };
    card.append(label, content, toggle); editor.append(card);
  };
  let uuid = 0;
  const ctx = { uuid: { v4: () => 'uuid-' + (++uuid) }, dom: { addStyle: () => () => {},
    inject(target, html, position) { const el = document.createElement('div'); el.dataset.spindleExt = 'persona_addon_organizer'; el.innerHTML = html; target.insertAdjacentElement(position, el); return el; }, uninject: el => el.remove()
  }, ui: { showConfirm: async () => ({ confirmed: true }) } };
  const context = { ctx, document, window, console, structuredClone, FormData, Blob, setTimeout, clearTimeout, requestAnimationFrame: () => {}, CustomEvent: window.CustomEvent,
    fetch: async (url, init = {}) => {
      requests.push({url,method:init.method || 'GET'});
      if (url.includes('personaAddonOrganizer')) { if (init.method === 'PUT') settings = JSON.parse(init.body).value; return response({ value: settings }); }
      if (url.includes('/settings/activePersonaId')) return response({ value: 'p' });
      if (url.includes('/settings/characterPersonaBindings')) return response({ value: bound ? { c: { personaId: 'p', addonStates: { adult25: true } } } : {} });
      if (url.startsWith('/api/v1/settings/')) return response({ value: '' });
      const match = url.match(/^\/api\/v1\/chats\/([^/?]+)/);
      if (match) {
        const chat = chats[match[1]];
        if (init.method === 'PATCH') { writes.push({ id: chat.id, body: JSON.parse(init.body) }); if (failPatch) return { ok: false, status: 500 }; Object.assign(chat.metadata, JSON.parse(init.body)); return response(chat); }
        if (nextRead) { nextRead = false; await new Promise(resolve => { heldRead = resolve; }); }
        return response(chat);
      }
      if (/\/personas\/p\/addons\//.test(url)) {
        const id = url.split('/addons/')[1].split('/')[0], item = [...persona.metadata.addons, ...persona.metadata.attached_global_addons].find(a => a.id === id);
        avatars.push({ id, method: init.method, headers: init.headers, body: init.body });
        if (init.method === 'DELETE') { delete item.avatar_image_id; delete item.avatar_crop_image_id; }
        else { const image = init.method === 'POST' ? { image_id: 'uploaded-image', avatar_crop_image_id: null } : JSON.parse(init.body); item.avatar_image_id = image.image_id; if (image.avatar_crop_image_id) item.avatar_crop_image_id = image.avatar_crop_image_id; else delete item.avatar_crop_image_id; }
        return response(persona);
      }
      if (url === '/api/v1/personas/p') { if (init.method === 'PUT') { const patch = JSON.parse(init.body); persona = {...persona,...patch}; } return response(persona); }
      if (url.startsWith('/api/v1/personas')) return response([persona]);
      if (url.startsWith('/api/v1/global-addons')) return response(globals);
      if (url === '/api/v1/characters/c') return response({ id: 'c', tags: [] });
      return response([]);
    }
  };
  const code = source.replace('  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));', '  const paint = () => Promise.resolve();').replace('  const repairTextOrderAfterNativeEdit = event => {', '  globalThis.api = {refreshData,mountEditor,mountChatPopover,chooseAddon,bindGroupAvatar,clearGroupAvatar,applyTagAutomation,waitForNativeDraft,layoutFor,mutateLayout,saveGroupText,flushGroupText,ensureGroupTextOrder,choicesSettled:()=>choiceChain,saved:()=>saveChain,textSaved:()=>groupTextChain}; return;\n  const repairTextOrderAfterNativeEdit = event => {').replace(/export\s*\{\s*setup\s*\};?\s*$/, '');
  runInNewContext(code + '\nsetup(ctx);', context); await context.api.refreshData(); await new Promise(resolve => setImmediate(resolve));
  const avatar = () => { const rows = [...persona.metadata.addons, ...persona.metadata.attached_global_addons], m = chats['chat-1'].metadata; for (const id of [...m.persona_addon_toggle_order.p].reverse()) { const row = rows.find(a => a.id === id); if (row?.avatar_image_id && m.persona_addon_states.p[id]) return row.avatar_image_id; } return null; };
  return { api: context.api, document, window, editor, popover, writes, avatars, requests, chats, avatar, persona: () => structuredClone(persona), settings: () => structuredClone(settings),
    setAvatar(id, image) { persona.metadata.addons.find(a => a.id === id).avatar_image_id = image; },
    setDefaultEnabled(id, enabled) { [...persona.metadata.addons, ...persona.metadata.attached_global_addons].find(a => a.id === id).enabled = enabled; }, fail() { failPatch = true; },
    hold() { nextRead = true; }, held: () => !!heldRead, release() { heldRead?.(); }, switchChat(id) { document.querySelector('[data-spindle-mount]').dataset.spindleScope = 'chat:' + id + ':composer'; } };
}

test('one chat-scoped save selects adult-cat and switches to attached-global teen-cat on an age change', async () => {
  const h = await harness(); await h.api.chooseAddon('p', { family: 'Cat demihuman' });
  assert.equal(h.writes.length, 1); assert.equal(h.avatar(), 'adult-cat-image');
  assert.equal(h.chats['chat-1'].metadata.custom_note, 'untouched'); assert.equal(h.chats['chat-1'].metadata.persona_addon_states.other.keep, true);
  await h.api.chooseAddon('p', { addonId: 'teen16' }); assert.equal(h.avatar(), 'teen-cat-image');
  assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.catAdult, false);
  assert.equal(h.chats['chat-2'].metadata.persona_addon_states, undefined);
  assert.equal(h.persona().metadata.addons[0].enabled, false);
});
test('a version with no avatar falls back to the adult image', async () => {
  const h = await harness({ catAvatar: false }); await h.api.chooseAddon('p', { family: 'Cat demihuman' }); assert.equal(h.avatar(), 'adult-image');
});
test('selecting an imageless version uses its age avatar even after another add-on supplied art', async () => {
  const h = await harness({ catAvatar: false }); h.setAvatar('shy', 'unrelated-image');
  h.chats['chat-1'].metadata.persona_addon_states.p.shy = true;
  h.chats['chat-1'].metadata.persona_addon_toggle_order.p.push('shy');
  await h.api.chooseAddon('p', { family: 'Cat demihuman' });
  assert.equal(h.avatar(), 'adult-image'); assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.shy, true);
});
test('character-bound age snapshots work when chat overrides are empty', async () => {
  const h = await harness({ bound: true }); await h.api.chooseAddon('p', { family: 'Cat demihuman' }); assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.catAdult, true);
});
test('rapid selections are serialized and use the latest committed age', async () => {
  const h = await harness(); await Promise.all([h.api.chooseAddon('p', { addonId: 'child8' }), h.api.chooseAddon('p', { family: 'Cat demihuman' })]);
  assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.catChild, true); assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.catAdult, false);
});
test('a failed save cannot commit partial context or version state', async () => {
  const h = await harness(), before = structuredClone(h.chats['chat-1'].metadata); h.fail(); await assert.rejects(h.api.chooseAddon('p', { addonId: 'child8' }), /500/); assert.deepEqual(h.chats['chat-1'].metadata, before);
});
test('a chat switch during a read prevents writing either chat', async () => {
  const h = await harness(); h.hold(); const save = h.api.chooseAddon('p', { addonId: 'child8' });
  while (!h.held()) await new Promise(resolve => setImmediate(resolve));
  h.switchChat('chat-2'); h.release(); await assert.rejects(save, /changed/); assert.equal(h.writes.length, 0);
});
test('group upload uses multipart once and references its image for the other members', async () => {
  const h = await harness(); await h.api.bindGroupAvatar('p', 'adult', null, new Blob(['image'], { type: 'image/png' }));
  assert.deepEqual(h.avatars.map(a => [a.id, a.method]), [['adult25', 'POST'], ['adult30', 'PUT']]); assert.equal(h.avatars[0].headers['Content-Type'], undefined);
  assert.equal(h.persona().metadata.addons[1].avatar_image_id, 'uploaded-image'); assert.equal(h.settings().personas.p.groups[0].avatar.image_id, 'uploaded-image');
  assert.equal(h.persona().metadata.untouched, 'keep'); assert.equal(h.persona().metadata.addons[0].content, 'text:adult25');
});
test('clear group image removes inherited images but preserves later custom images', async () => {
  const h = await harness(); await h.api.bindGroupAvatar('p', 'adult', { image_id: 'shared', avatar_crop_image_id: null });
  h.setAvatar('adult30', 'custom'); await h.api.clearGroupAvatar('p', 'adult');
  assert.equal(h.persona().metadata.addons[0].avatar_image_id, undefined); assert.equal(h.persona().metadata.addons[1].avatar_image_id, 'custom'); assert.equal(h.settings().personas.p.groups[0].avatar, undefined);
});
test('editor keeps version controls in group options and picker shows one family choice', async () => {
  const h = await harness(); h.api.mountEditor(h.editor);
  assert.equal(h.editor.querySelector('[aria-label="Exclusive selection set for Adult"]').value, 'Age');
  assert.ok(h.editor.querySelector('[aria-label="Upload avatar for Adult"]')); assert.equal(h.editor.querySelectorAll('[aria-label="Shared choice name"]').length, 3);
  assert.equal(h.editor.querySelectorAll('[data-pao-addon-id] .pao-variant-config, [data-pao-addon-id] .pao-version-tree').length, 0);
  assert.equal(h.editor.querySelectorAll('.pao-group-options .pao-variant-config').length, 3);
  assert.ok(h.editor.querySelector('.pao-group-options .pao-version-tree'));
  h.api.mountChatPopover(h.popover); assert.equal(h.popover.querySelectorAll('.pao-variant-choice').length, 1); assert.equal(h.popover.querySelector('.pao-variant-label').textContent, 'Cat demihuman'); assert.equal(h.popover.querySelectorAll('.pao-variant-hidden').length, 3);
});

test('each new editor opens collapsed, while Expand all and current-session expansions still work', async () => {
  const h=await harness();h.api.mountEditor(h.editor);
  const toggles=()=>[...h.editor.querySelectorAll('.pao-collapse')];
  assert.ok(toggles().length>0);assert.ok(toggles().every(b=>b.getAttribute('aria-expanded')==='false'));
  assert.equal(h.requests.filter(r=>r.method==='PUT'&&r.url.includes('personaAddonOrganizer')).length,0,'opening does not rewrite saved settings');
  h.editor.querySelector('[aria-label="Expand all groups"]').click();await h.api.saved();assert.ok(toggles().every(b=>b.getAttribute('aria-expanded')==='true'));
  await h.api.refreshData();h.api.mountEditor(h.editor);assert.ok(toggles().every(b=>b.getAttribute('aria-expanded')==='true'),'refresh within the same open editor preserves expansion');
  const next=await harness({layoutOverride:h.settings().personas.p});next.api.mountEditor(next.editor);assert.ok([...next.editor.querySelectorAll('.pao-collapse')].every(b=>b.getAttribute('aria-expanded')==='false'),'reopening starts collapsed despite saved expansions');
});

test('group textarea creates one native add-on, saves paragraphs, and places it before selected content', async () => {
  const h=await harness();h.api.mountEditor(h.editor);
  assert.equal(h.editor.querySelector('[aria-label="Automatic group add-on for Adult"]'),null);
  let field=h.editor.querySelector('[aria-label="Group add-on text for Adult"]');assert.ok(field);
  const text='Adult group description.\n\nSecond paragraph with {{user}}.';
  field.value=text;field.dispatchEvent(new h.window.Event('input'));await h.api.flushGroupText('p:adult');
  const group=h.settings().personas.p.groups[0],addon=h.persona().metadata.addons.find(a=>a.id===group.textAddonId);
  assert.equal(group.text,text);assert.equal(group.baseAddonId,addon.id);assert.equal(addon.content,text);assert.equal(addon.enabled,false);
  assert.ok(addon.sort_order<Math.min(...h.persona().metadata.addons.filter(a=>a.id!==addon.id).map(a=>a.sort_order||0)));
  await h.api.applyTagAutomation();assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p[addon.id],true);
  const active=h.chats['chat-1'].metadata.persona_addon_states.p;
  const composed=[h.persona().description,...h.persona().metadata.addons.filter(a=>active[a.id]??a.enabled).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).map(a=>a.content)].join('\n');
  assert.equal(composed,'Main persona description.\n'+text+'\ntext:adult25');
  await h.api.refreshData();h.api.mountEditor(h.editor);field=h.editor.querySelector('[aria-label="Group add-on text for Adult"]');assert.equal(field.value,text);
  field.value='Changed group text.';field.dispatchEvent(new h.window.Event('input'));await h.api.flushGroupText('p:adult');
  assert.equal(h.persona().metadata.addons.filter(a=>a.label.includes('Group text')).length,1);assert.equal(h.persona().metadata.addons.find(a=>a.id===addon.id).content,'Changed group text.');
  field.value='';field.dispatchEvent(new h.window.Event('input'));await h.api.flushGroupText('p:adult');await h.api.applyTagAutomation();
  assert.equal(h.persona().metadata.addons.find(a=>a.id===addon.id).content,'');assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p[addon.id],false);
});

test('rapid group typing retains the final text and creates only one managed add-on', async () => {
  const h=await harness();h.api.mountEditor(h.editor);const field=h.editor.querySelector('[aria-label="Group add-on text for Adult"]');
  field.value='First draft';field.dispatchEvent(new h.window.Event('input'));const first=h.api.flushGroupText('p:adult');
  field.value='The final edited group text.\n\nKeep paragraphs.';field.dispatchEvent(new h.window.Event('input'));await first;await h.api.flushGroupText('p:adult');
  const group=h.settings().personas.p.groups[0];assert.equal(group.text,field.value);assert.equal(h.persona().metadata.addons.find(a=>a.id===group.textAddonId).content,field.value);assert.equal(h.persona().metadata.addons.filter(a=>a.label.includes('Group text')).length,1);
});

test('saved group text can finish after closing the editor and does not change the main description', async () => {
  const h=await harness();h.editor.remove();await h.api.saveGroupText(h.editor,'p','adult','Text saved after closing.');
  const group=h.settings().personas.p.groups[0],addon=h.persona().metadata.addons.find(a=>a.id===group.textAddonId);assert.equal(addon.content,'Text saved after closing.');assert.equal(addon.enabled,false);assert.equal(h.persona().description,'Main persona description.');assert.equal(h.persona().metadata.untouched,'keep');
});

test('a failed native creation preserves the text and retry does not require retyping', async () => {
  const h=await harness();h.api.mountEditor(h.editor);const add=h.editor.querySelector('._sectionAddBtn_test');add.remove();const field=h.editor.querySelector('[aria-label="Group add-on text for Adult"]');
  field.value='Never lose this text.';field.dispatchEvent(new h.window.Event('input'));await h.api.flushGroupText('p:adult');assert.equal(h.settings().personas.p.groups[0].text,field.value);assert.equal(h.persona().metadata.addons.some(a=>a.label.includes('Group text')),false);
  h.editor.append(add);await h.api.flushGroupText('p:adult');assert.equal(h.persona().metadata.addons.filter(a=>a.label.includes('Group text')).length,1);
});

test('managed text does not appear as a separate ungrouped choice or editor card', async () => {
  const h=await harness();h.api.mountEditor(h.editor);await h.api.saveGroupText(h.editor,'p','adult','Group text');await h.api.refreshData();h.api.mountEditor(h.editor);
  const id=h.settings().personas.p.groups[0].textAddonId,layout=h.api.layoutFor('p');assert.equal(layout.ungroupedOrder.includes(id),false);assert.ok(layout.groups.every(g=>!g.addonIds.includes(id)));assert.ok(h.editor.querySelector('[data-pao-addon-id="'+id+'"]').classList.contains('pao-group-text-native-hidden'));
});

test('saving a legacy linked add-on copies its text without rewriting the original', async () => {
  const h=await harness({groupBase:true});h.api.mountEditor(h.editor);const field=h.editor.querySelector('[aria-label="Group add-on text for Adult"]');assert.equal(field.value,'text:shy');
  [...field.closest('.pao-group-options-body').querySelectorAll('button')].find(b=>b.textContent==='Save group text').click();await h.api.flushGroupText('p:adult');
  const group=h.settings().personas.p.groups[0];assert.notEqual(group.textAddonId,'shy');assert.equal(h.persona().metadata.addons.find(a=>a.id==='shy').content,'text:shy');assert.equal(h.persona().metadata.addons.find(a=>a.id===group.textAddonId).content,'text:shy');
});

test('clearing legacy text stops its automatic add-on immediately without clearing its original body', async () => {
  const h=await harness({groupBase:true});await h.api.applyTagAutomation();h.api.mountEditor(h.editor);const field=h.editor.querySelector('[aria-label="Group add-on text for Adult"]');field.value='';field.dispatchEvent(new h.window.Event('input'));await h.api.flushGroupText('p:adult');
  assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.shy,false);assert.equal(h.persona().metadata.addons.find(a=>a.id==='shy').content,'text:shy');
});

test('group base and age switch commit together, preserve avatars, and never modify persona defaults', async () => {
  const h=await harness({groupBase:true});h.setAvatar('shy','helper-avatar');await h.api.applyTagAutomation();
  const metadata=h.chats['chat-1'].metadata;assert.equal(metadata.persona_addon_states.p.shy,true);assert.equal(h.avatar(),'adult-image');
  const before=h.writes.length;await h.api.chooseAddon('p',{addonId:'teen16'});assert.equal(h.writes.length,before+1);
  assert.equal(metadata.persona_addon_states.p.shy,false);assert.equal(metadata.persona_addon_states.p.teen16,true);
  assert.equal(h.chats['chat-2'].metadata.persona_addon_states,undefined);assert.equal(h.persona().metadata.addons.find(a=>a.id==='shy').enabled,false);
});

test('simple group clicks are intercepted so shared content is included in the same save', async () => {
  const h=await harness();h.api.mutateLayout('p',l=>{const g=l.groups.find(g=>g.id==='adult');delete g.selectionSet;g.baseAddonId='shy';l.variants={};},'Set group base');
  await h.api.saved();for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));
  h.api.mountChatPopover(h.popover);const button=h.popover.querySelector('[data-addon="adult25"]');const e=new h.window.Event('click',{bubbles:true,cancelable:true});button.dispatchEvent(e);await h.api.choicesSettled();
  assert.equal(e.defaultPrevented,true);assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.adult25,false);assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.shy,false);
});

test('active group reconciliation is idle after its first helper save and respects manual helpers', async () => {
  const h=await harness({groupBase:true});await h.api.applyTagAutomation();const count=h.writes.length;
  await h.api.applyTagAutomation();await h.api.applyTagAutomation();assert.equal(h.writes.length,count);
  const m=h.chats['chat-1'].metadata;m.pao_group_addons.other={keep:{enabledBefore:true}};
  await h.api.chooseAddon('p',{addonId:'adult25'});assert.equal(m.pao_group_addons.other.keep.enabledBefore,true);assert.equal(m.persona_addon_states.p.shy,false);
});

test('attached global add-ons can supply shared group content without changing their defaults', async () => {
  const h=await harness();h.api.mutateLayout('p',l=>{delete l.variants.catTeen;l.groups[0].baseAddonId='catTeen';},'Attach shared global content');await h.api.saved();for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.catTeen,true);assert.equal(h.persona().metadata.attached_global_addons[0].enabled,false);
  await h.api.chooseAddon('p',{addonId:'adult25'});assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.catTeen,false);
});

test('a manually enabled shared add-on keeps its enabled state after leaving the group', async () => {
  const h=await harness();h.setDefaultEnabled('shy',true);await h.api.refreshData();
  h.api.mutateLayout('p',l=>{l.groups[0].baseAddonId='shy';},'Assign existing manual add-on');await h.api.saved();for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.chats['chat-1'].metadata.pao_group_addons.p.shy.enabledBefore,true);
  await h.api.chooseAddon('p',{addonId:'adult25'});assert.equal(h.chats['chat-1'].metadata.persona_addon_states.p.shy,true);assert.equal(h.persona().metadata.addons.find(a=>a.id==='shy').enabled,true);
});

test('external age changes reconcile the chosen family once and do not write repeatedly', async () => {
  const h = await harness(); await h.api.chooseAddon('p', { family: 'Cat demihuman' });
  const m = h.chats['chat-1'].metadata; m.persona_addon_states.p.adult25 = false; m.persona_addon_states.p.teen16 = true;
  m.persona_addon_toggle_order.p.push('teen16');
  await h.api.applyTagAutomation(); assert.equal(h.avatar(), 'teen-cat-image');
  assert.equal(m.persona_addon_states.p.catAdult, false); assert.equal(m.persona_addon_states.p.catTeen, true);
  const count = h.writes.length; await h.api.applyTagAutomation(); assert.equal(h.writes.length, count);
});
test('reconciliation preserves a later unrelated native avatar choice', async () => {
  const h = await harness(); await h.api.chooseAddon('p', { family: 'Cat demihuman' });
  h.setAvatar('shy', 'shy-image'); const m = h.chats['chat-1'].metadata;
  m.persona_addon_states.p.shy = true; m.persona_addon_toggle_order.p.push('shy');
  const count = h.writes.length; await h.api.applyTagAutomation();
  assert.equal(h.writes.length, count); assert.equal(h.avatar(), 'shy-image');
});
test('group avatars work for attached global versions as well as local ones', async () => {
  const h = await harness(); await h.api.bindGroupAvatar('p', 'species', { image_id: 'shared-cat', avatar_crop_image_id: null });
  assert.equal(h.persona().metadata.attached_global_addons[0].avatar_image_id, 'shared-cat');
  assert.deepEqual(h.avatars.map(a => a.id), ['catAdult', 'catTeen', 'catChild']);
});
test('rebuilding the picker restores one family row and clears obsolete hidden native rows', async () => {
  const h = await harness(); h.api.mountChatPopover(h.popover);
  await h.api.chooseAddon('p', { family: 'Cat demihuman' }); h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelectorAll('.pao-variant-choice').length, 1);
  h.api.mutateLayout('p', draft => { draft.variants = {}; }, 'Clear mappings');
  h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelectorAll('.pao-variant-choice').length, 0);
  assert.equal(h.popover.querySelectorAll('.pao-variant-hidden').length, 0);
});


test('native draft checks recognize an enabled attached global add-on before image operations', async () => {
  const h = await harness(); h.setDefaultEnabled('catTeen', true); h.api.mountEditor(h.editor);
  const card = h.editor.querySelector('[data-pao-addon-id="catTeen"]');
  const toggle = h.document.createElement('button'); toggle.className = '_addonToggle_test _addonToggleActiveGlobal_test'; card.append(toggle);
  const saved = await h.api.waitForNativeDraft('p');
  assert.equal(saved.metadata.attached_global_addons[0].enabled, true);
});


test('a newly selected independent family takes avatar precedence over an earlier family', () => {
  const l = layout(); l.variants.shy = { family: 'Style', when: 'group:adult' };
  const rows = addons().map(a => ({ ...a, avatar_image_id: a.id + '-image' }));
  const result = model.planAddonChoice(l, rows, { adult25: true, shy: true }, ['adult25', 'shy'], ['style'], { family: 'Cat demihuman' });
  assert.equal(result.states.shy, true); assert.equal(result.states.catAdult, true);
  assert.equal(result.order.at(-1), 'catAdult');
});


test('a pending selection cannot redraw headings after its picker controller was replaced', async () => {
  const h = await harness(); await h.api.chooseAddon('p', { family: 'Cat demihuman' });
  h.api.mountChatPopover(h.popover);
  const count = h.popover.querySelectorAll('.pao-chat-group').length;
  h.hold(); h.popover.querySelector('.pao-variant-choice').dispatchEvent(new h.window.Event('click', { bubbles: true }));
  while (!h.held()) await new Promise(resolve => setImmediate(resolve));
  h.api.mutateLayout('p', draft => { draft.groups[0].name = 'Adult ages'; }, 'Rename group');
  h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelectorAll('.pao-chat-group').length, count);
  h.release(); await h.api.choicesSettled(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.popover.querySelectorAll('.pao-chat-group').length, count);
  h.api.mountChatPopover(h.popover);
  assert.equal(h.popover.querySelectorAll('.pao-chat-group').length, count);
  assert.equal(h.popover.querySelectorAll('.pao-variant-choice').length, 1);
});

test('a native row replacement rebinds the picker even when IDs and labels stay the same', async () => {
  const h = await harness(); h.api.mountChatPopover(h.popover);
  const count = h.popover.querySelectorAll('.pao-chat-group').length;
  const old = h.popover.querySelector('[data-addon="adult25"]'), replacement = old.cloneNode(true);
  replacement.style.removeProperty('order'); old.replaceWith(replacement);
  h.api.mountChatPopover(h.popover);
  assert.ok(Number(replacement.style.order) >= 100);
  assert.equal(h.popover.querySelectorAll('.pao-chat-group').length, count);
});


test('manual selections use one fresh chat read and one save without fetching character data', async () => {
  const h=await harness(); const start=h.requests.length;
  await h.api.chooseAddon('p',{family:'Cat demihuman'});
  const requests=h.requests.slice(start);
  assert.equal(requests.filter(r=>r.url==='/api/v1/characters/c').length,0);
  assert.equal(requests.filter(r=>r.url.startsWith('/api/v1/chats/')&&r.method==='GET').length,1);
  assert.equal(requests.filter(r=>r.method==='PATCH').length,1);
});

test('pending clicks update feedback without rebuilding category or group headings', async () => {
  const h=await harness(); await h.api.chooseAddon('p',{family:'Cat demihuman'}); h.api.mountChatPopover(h.popover);
  const heading=h.popover.querySelector('.pao-chat-group');
  h.hold(); h.popover.querySelector('.pao-variant-choice').dispatchEvent(new h.window.Event('click',{bubbles:true}));
  for(let n=0;!h.held()&&n<100;n++) await new Promise(resolve=>setImmediate(resolve));
  assert.ok(h.held(),'selection began its fresh read');
  assert.equal(h.popover.querySelector('.pao-chat-group'),heading);
  assert.match(h.popover.querySelector('.pao-choice-status').textContent,/Saving choice/);
  h.release(); await h.api.choicesSettled(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.popover.querySelector('.pao-chat-group'),heading);
});

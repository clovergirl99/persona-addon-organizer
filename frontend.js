// src/model.ts
var EMPTY_SETTINGS = { version: 1, personas: {} };
function uniqueStrings(value) {
  if (!Array.isArray(value))
    return [];
  const seen = new Set;
  const result = [];
  for (const item of value) {
    if (typeof item !== "string")
      continue;
    const clean = item.trim();
    const key = clean.toLocaleLowerCase();
    if (!clean || seen.has(key))
      continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}
function alphabeticalAddonIds(ids, labels) {
  return [...ids].sort((a, b) => String(labels.get(a) || '').localeCompare(String(labels.get(b) || ''), undefined, { sensitivity: 'base', numeric: true }));
}
function normalizeLayout(value, addonIds) {
  const raw = value && typeof value === "object" ? value : {};
  const textIds = new Set((Array.isArray(raw.groups) ? raw.groups : []).map(group => group?.textAddonId).filter(id => addonIds.includes(id)));
  const categories = [];
  const categoryIds = new Set;
  for (const item of Array.isArray(raw.categories) ? raw.categories : []) {
    if (!item || typeof item !== "object") continue;
    let id = typeof item.id === "string" ? item.id.trim() : "";
    if (!id || id === "__uncategorized__" || categoryIds.has(id)) {
      let index = categories.length + 1;
      while (categoryIds.has("category-" + index)) index++;
      id = "category-" + index;
    }
    categoryIds.add(id);
    categories.push({ id, name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : "Untitled category" });
  }
  const known = new Set(addonIds);
  const claimed = new Set;
  const groupIds = new Set;
  const groups = [];
  for (const item of Array.isArray(raw.groups) ? raw.groups : []) {
    if (!item || typeof item !== "object")
      continue;
    const candidate = item;
    let id = typeof candidate.id === "string" ? candidate.id.trim() : "";
    if (!id || groupIds.has(id))
      id = `group-${groups.length + 1}`;
    groupIds.add(id);
    const addonIdsInGroup = uniqueStrings(candidate.addonIds).filter((addonId) => known.has(addonId) && !claimed.has(addonId) && !textIds.has(addonId));
    addonIdsInGroup.forEach((addonId) => claimed.add(addonId));
    const group = { id, name: typeof candidate.name === "string" && candidate.name.trim() ? candidate.name.trim() : "Untitled group", addonIds: addonIdsInGroup, categoryId: categoryIds.has(candidate.categoryId) ? candidate.categoryId : "" };
    if (typeof candidate.selectionSet === "string" && candidate.selectionSet.trim()) group.selectionSet = candidate.selectionSet.trim().slice(0, 80);
    if (typeof candidate.baseAddonId === "string" && known.has(candidate.baseAddonId)) group.baseAddonId = candidate.baseAddonId;
    if (typeof candidate.text === 'string') group.text = candidate.text;
    if (typeof candidate.textAddonId === 'string' && known.has(candidate.textAddonId)) {
      group.textAddonId = candidate.textAddonId;
      if (typeof group.text === 'string') { if (group.text.trim()) group.baseAddonId = group.textAddonId; else delete group.baseAddonId; }
    } else if (typeof group.text === 'string') delete group.baseAddonId;
    if (candidate.avatar && typeof candidate.avatar.image_id === "string" && candidate.avatar.image_id) {
      group.avatar = { image_id: candidate.avatar.image_id, avatar_crop_image_id: typeof candidate.avatar.avatar_crop_image_id === "string" ? candidate.avatar.avatar_crop_image_id : null };
      if (candidate.avatar.members && typeof candidate.avatar.members === "object") {
        group.avatar.members = Object.fromEntries(Object.entries(candidate.avatar.members).filter(([member, image]) => known.has(member) && image && typeof image.image_id === "string").map(([member, image]) => [member, { image_id: image.image_id, avatar_crop_image_id: typeof image.avatar_crop_image_id === "string" ? image.avatar_crop_image_id : null }]));
      }
    }
    groups.push(group);
  }
  const ungroupedOrder = uniqueStrings(raw.ungroupedOrder).filter((addonId) => known.has(addonId) && !claimed.has(addonId) && !textIds.has(addonId));
  for (const addonId of addonIds) {
    if (!claimed.has(addonId) && !ungroupedOrder.includes(addonId) && !textIds.has(addonId))
      ungroupedOrder.push(addonId);
  }
  const addonCategories = Object.fromEntries(Object.entries(raw.addonCategories && typeof raw.addonCategories === 'object' ? raw.addonCategories : {}).filter(([id, category]) => known.has(id) && !claimed.has(id) && categoryIds.has(category)));
  const tagRules = {};
  if (raw.tagRules && typeof raw.tagRules === "object") {
    for (const [addonId, tags] of Object.entries(raw.tagRules)) {
      if (!known.has(addonId))
        continue;
      const clean = uniqueStrings(tags);
      if (clean.length)
        tagRules[addonId] = clean;
    }
  }
  const validCollapseIds = new Set([...groups.map((group) => group.id), "__ungrouped__"]);
  const collapsedGroupIds = uniqueStrings(raw.collapsedGroupIds).filter((id) => validCollapseIds.has(id));
  const collapsedCategoryIds = uniqueStrings(raw.collapsedCategoryIds).filter(id => categoryIds.has(id) || id === "__uncategorized__");
  const variants = {};
  for (const [id, rule] of Object.entries(raw.variants && typeof raw.variants === "object" ? raw.variants : {})) {
    if (known.has(id) && rule && typeof rule.family === "string" && rule.family.trim()) {
      variants[id] = { family: rule.family.trim().slice(0, 100), when: typeof rule.when === "string" ? rule.when : "" };
      if (Array.isArray(rule.also) && rule.also.length) variants[id].also = uniqueStrings(rule.also);
      if (rule.automatic === true) {
        variants[id].automatic = true;
        variants[id].parentId = typeof rule.parentId === "string" ? rule.parentId : "";
        variants[id].name = typeof rule.name === "string" ? rule.name.trim().slice(0, 120) : "";
      }
    }
  }
  // Supplemental group content must be a normal local/attached add-on, not an
  // image-only node or a conditional version selected by the family resolver.
  for (const group of groups) if (variants[group.baseAddonId]) delete group.baseAddonId;
  return { categories, groups, ungroupedOrder, addonCategories, tagRules, collapsedGroupIds, collapsedCategoryIds, variants };
}
function groupTextIds(layout) { return new Set(layout.groups.map(group => group.textAddonId).filter(Boolean)); }
function orderGroupTextAddons(layout, addons) {
  const ids = groupTextIds(layout), byId = new Map(addons.map(addon => [addon.id, addon]));
  const original = [...addons].sort((a,b) => (Number.isFinite(a.sort_order) ? a.sort_order : 0) - (Number.isFinite(b.sort_order) ? b.sort_order : 0));
  const ordered = [], placed = new Set();
  const place = id => { if (byId.has(id) && !placed.has(id)) { ordered.push(id); placed.add(id); } };
  // Keep each common-text block adjacent to its choices. Disabled choices are
  // filtered by Lumiverse when composing {{persona}}, so whichever member is
  // selected follows its group text, ahead of unrelated content.
  for (const group of layout.groups) {
    const text = byId.get(group.textAddonId);
    if (!text || !(typeof group.text === 'string' ? group.text : text.content || '').trim()) continue;
    place(text.id);
    for (const addon of original) if (group.addonIds.includes(addon.id) && !ids.has(addon.id)) place(addon.id);
  }
  for (const addon of original) place(addon.id);
  const positions = new Map(ordered.map((id,index) => [id,index]));
  return addons.map(addon => ({ ...addon, sort_order: positions.get(addon.id), ...(ids.has(addon.id) ? {outlet_name:''} : {}) }));
}
function categorySections(layout) {
  const sections = layout.categories.map(category => ({ ...category, directIds: layout.ungroupedOrder.filter(id => layout.addonCategories?.[id] === category.id), groups: layout.groups.filter(group => group.categoryId === category.id) }));
  sections.push({ id: "__uncategorized__", name: "Uncategorized", directIds: [], groups: [
    ...layout.groups.filter(group => !group.categoryId),
    { id: "__ungrouped__", name: "Ungrouped", addonIds: layout.ungroupedOrder.filter(id => !layout.addonCategories?.[id]) }
  ] });
  return sections;
}
function normalizeSettings(value) {
  const raw = value && typeof value === "object" ? value : {};
  const personas = raw.personas && typeof raw.personas === "object" ? raw.personas : {};
  return { version: 1, personas };
}
function resolveTagRuleStates(layout, characterTags) {
  const present = new Set(characterTags.map((tag) => tag.trim().toLocaleLowerCase()).filter(Boolean));
  const states = {};
  for (const [addonId, tags] of Object.entries(layout.tagRules)) {
    if (!tags.length)
      continue;
    states[addonId] = tags.some((tag) => present.has(tag.trim().toLocaleLowerCase()));
  }
  return states;
}
function moveItem(items, id, direction) {
  const index = items.indexOf(id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= items.length)
    return items;
  const next = [...items];
  [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
  return next;
}

// Conditional choices are explicit ID-based mappings; labels never guess age.
function familyKey(value) { return String(value || "").trim().toLocaleLowerCase(); }
function variantFamilies(layout) {
  const families = new Map;
  for (const [id, rule] of Object.entries(layout.variants || {})) {
    const key = familyKey(rule.family);
    if (!families.has(key)) families.set(key, { key, name: rule.family, ids: [] });
    families.get(key).ids.push(id);
    if (rule.automatic) families.get(key).automatic = true;
  }
  return [...families.values()];
}
function conditionsFor(rule) { return uniqueStrings([rule.when, ...(Array.isArray(rule.also) ? rule.also : [])]); }
function conditionSources(layout, rule, condition) {
  if (condition.startsWith('addon:')) return [condition.slice(6)];
  if (condition.startsWith('family:')) return Object.entries(layout.variants).filter(([, item]) => familyKey(item.family) === condition.slice(7) && familyKey(item.family) !== familyKey(rule.family)).map(([id]) => id);
  if (condition.startsWith('group:')) {
    const group = layout.groups.find(group => group.id === condition.slice(6));
    const ids = (group?.addonIds || []).filter(id => id !== group.baseAddonId);
    const plain = ids.filter(id => !layout.variants[id]);
    return plain.length ? plain : ids.filter(id => !layout.variants[id]?.automatic && familyKey(layout.variants[id]?.family) !== familyKey(rule.family));
  }
  return [];
}
function variantMatchInfo(layout, id, states, visiting = new Set()) {
  const rule = layout.variants[id];
  if (!rule || visiting.has(id)) return null;
  const path = new Set(visiting); path.add(id);
  const conditions = conditionsFor(rule);
  if (!conditions.length) return null;
  let depth = 0, exact = 0; const sources = new Set();
  for (const condition of conditions) {
    const available = conditionSources(layout, rule, condition).filter(source => states[source] === true).map(source => {
      const info = layout.variants[source] ? variantMatchInfo(layout, source, states, path) : { depth: 0 };
      return info ? { source, depth: info.depth } : null;
    }).filter(Boolean);
    if (!available.length) return null;
    depth = Math.max(depth, ...available.map(item => item.depth));
    for (const item of available) sources.add(item.source);
    if (condition.startsWith('addon:')) exact++;
  }
  return { depth: depth + 1, conditions: conditions.length, exact, sources: [...sources] };
}
function variantMatches(layout, rule, states) {
  const id = Object.keys(layout.variants).find(id => layout.variants[id] === rule);
  return !!id && !!variantMatchInfo(layout, id, states);
}
function compareSpecificity(a, b) { return a.depth - b.depth || a.conditions - b.conditions || a.exact - b.exact; }
function matchingVariant(layout, family, states) {
  const matches = family.ids.map(id => ({ id, info: variantMatchInfo(layout, id, states) })).filter(item => item.info).sort((a,b) => compareSpecificity(b.info,a.info));
  return matches.length && (matches.length === 1 || compareSpecificity(matches[0].info, matches[1].info) !== 0) ? matches[0].id : null;
}
function familyResolutionOrder(layout, families, order = []) {
  const remaining = new Map(families.map(family => [family.key, family])), resolved = [], done = new Set();
  while (remaining.size) {
    const ready = [...remaining.values()].filter(family => family.ids.every(id => conditionsFor(layout.variants[id]).every(condition => conditionSources(layout, layout.variants[id], condition).every(source => !layout.variants[source] || done.has(familyKey(layout.variants[source].family))))));
    if (!ready.length) break; // Cycles and their dependents stay disabled.
    ready.sort((a,b) => Math.max(-1,...a.ids.map(id=>order.indexOf(id))) - Math.max(-1,...b.ids.map(id=>order.indexOf(id))));
    for (const family of ready) { remaining.delete(family.key); done.add(family.key); resolved.push(family); }
  }
  return { ordered: resolved, blocked: [...remaining.keys()] };
}
function planAddonChoice(layout, addons, current, previousOrder, previousFamilies, action, previousGroupAddons = {}) {
  const byId = new Map(addons.map(addon=>[addon.id,addon]));
  const hasAvatar = id => !!(byId.get(id)?.avatar_image_id || byId.get(id)?.avatar_crop_image_id);
  const states = Object.fromEntries(addons.map(addon => [addon.id, typeof current?.[addon.id] === 'boolean' ? current[addon.id] : addon.enabled === true]));
  // Strip only the last automatic overlay before evaluating real choices.
  // This prevents a shared add-on from keeping its own group alive, chaining
  // into another group, or leaking across an exclusive age change.
  const managed = {};
  for (const [id, record] of Object.entries(previousGroupAddons || {})) {
    if (byId.has(id) && record && typeof record.enabledBefore === 'boolean') {
      managed[id] = typeof action.baselineOverrides?.[id] === 'boolean' ? action.baselineOverrides[id] : record.enabledBefore;
      states[id] = managed[id];
    }
  }
  if (action.addonId && Object.hasOwn(managed, action.addonId) && layout.groups.some(group => group.baseAddonId === action.addonId && group.addonIds.some(id => id !== group.baseAddonId && states[id] && !layout.variants[id]?.automatic))) {
    throw new Error('This add-on follows an active group. Turn off that group’s choices or clear its group add-on assignment to disable it.');
  }
  const families = variantFamilies(layout), familyByKey = new Map(families.map(family=>[family.key,family]));
  const chosen = new Set((Array.isArray(previousFamilies) ? previousFamilies : families.filter(family=>!family.automatic && family.ids.some(id=>states[id])).map(family=>family.key)).filter(key=>familyByKey.has(key) && !familyByKey.get(key).automatic));
  let order = uniqueStrings(previousOrder).filter(id=>byId.has(id));
  const touch = id => { order = [...order.filter(item=>item!==id),id]; };
  const exclusive = (id, exceptFamily) => {
    const group = layout.groups.find(group=>group.addonIds.includes(id));
    if (!group?.selectionSet) return;
    for (const peer of layout.groups.filter(item=>familyKey(item.selectionSet)===familyKey(group.selectionSet))) for (const member of peer.addonIds) {
      if (layout.groups.some(item => item.baseAddonId === member)) continue;
      const key = familyKey(layout.variants[member]?.family);
      if (exceptFamily && key===exceptFamily) continue;
      states[member]=false; if (key) chosen.delete(key);
    }
  };
  if (action.family) {
    const key=familyKey(action.family),family=familyByKey.get(key);
    if (!family || family.automatic) throw new Error('This conditional choice no longer exists.');
    if(chosen.has(key))chosen.delete(key);
    else {
      const match=matchingVariant(layout,family,states);
      if(!match)throw new Error('Choose one matching age or parent context first. No unique version is configured for the current selection.');
      exclusive(match,key);chosen.add(key);
    }
  } else if(!action.reconcile) {
    const id=action.addonId;if(!byId.has(id) || layout.variants[id]?.automatic)throw new Error('This add-on is not a manual choice.');
    const next=!states[id];if(next)exclusive(id);states[id]=next;touch(id);
  }
  const previouslyEnabled = new Set(Object.keys(states).filter(id=>states[id]));
  for(const id of Object.keys(layout.variants))states[id]=false;
  const selectedIds = action.family ? familyByKey.get(familyKey(action.family))?.ids || [] : [];
  const resolutionOrder = selectedIds.length ? [...order.filter(id=>!selectedIds.includes(id)), ...selectedIds] : order;
  const resolution=familyResolutionOrder(layout,families,resolutionOrder);
  for(const family of resolution.ordered) {
    const match=(family.automatic || chosen.has(family.key))?matchingVariant(layout,family,states):null;
    if(!match)continue;
    states[match]=true;
    const info=variantMatchInfo(layout,match,states),rule=layout.variants[match];
    const latestContext=Math.max(-1,...info.sources.filter(id=>states[id]).map(id=>order.indexOf(id)));
    if(!action.reconcile || !previouslyEnabled.has(match) || latestContext>order.indexOf(match)) {
      if(!hasAvatar(match)) {
        const fallback=info.sources.filter(id=>states[id]&&hasAvatar(id)).sort((a,b)=>order.indexOf(a)-order.indexOf(b)).at(-1);
        if(fallback)touch(fallback);
      }
      touch(match);
    }
  }
  // A parent that owns an image tree keeps its base image until a deeper,
  // matching sub-version supplies art. All image-only nodes are chat-scoped.
  const photoTarget=(id,seen=new Set())=>{
    if(seen.has(id)||!states[id])return null;
    if(hasAvatar(id))return id;
    const path=new Set(seen);path.add(id);const rule=layout.variants[id];
    if(rule?.automatic){
      if(rule.parentId.startsWith('group:')) return conditionSources(layout,rule,rule.parentId).filter(source=>states[source]).sort((a,b)=>order.indexOf(b)-order.indexOf(a)).map(source=>photoTarget(source,path)).find(Boolean)||null;
      return photoTarget(rule.parentId,path);
    }
    const info=rule?variantMatchInfo(layout,id,states):null;
    return info?.sources.slice().sort((a,b)=>order.indexOf(b)-order.indexOf(a)).map(source=>photoTarget(source,path)).find(Boolean)||null;
  };
  const treeIds = new Set();
  for(const [id,rule] of Object.entries(layout.variants))if(rule.automatic){treeIds.add(id);if(rule.parentId?.startsWith('group:'))for(const source of conditionSources(layout,rule,rule.parentId))treeIds.add(source);else if(rule.parentId)treeIds.add(rule.parentId);}
  const candidates=[...treeIds].filter(id=>states[id]).map(id=>{
    const info=layout.variants[id]?variantMatchInfo(layout,id,states):{depth:0,conditions:0,exact:0,sources:[]};
    const target=photoTarget(id);
    return info&&target?{id,target,info,last:Math.max(order.indexOf(id),...info.sources.map(source=>order.indexOf(source)))}:null;
  }).filter(Boolean).sort((a,b)=>compareSpecificity(b.info,a.info)||b.last-a.last);
  const winner=candidates[0],lastPhoto=order.filter(id=>states[id]&&hasAvatar(id)).at(-1);
  if(winner&&lastPhoto!==winner.target){touch(winner.target);if(winner.id!==winner.target)touch(winner.id);}
  // Evaluate every group against the resolved manual/conditional selections
  // BEFORE adding any helpers. Helpers add content; they do not select groups
  // or participate in image-version resolution.
  const required = new Set(layout.groups.filter(group => byId.has(group.baseAddonId) && !layout.variants[group.baseAddonId] && group.addonIds.some(id => id !== group.baseAddonId && states[id] && !layout.variants[id]?.automatic)).map(group => group.baseAddonId));
  const groupAddons = {};
  for (const id of required) { groupAddons[id] = { enabledBefore: states[id] === true }; states[id] = true; }
  // Older helper records disappear after their last group is deselected. Their
  // manual baseline was restored above. Lowest avatar priority preserves the
  // selected group's base avatar and deeper image sub-versions.
  const helpers = [...required];
  order = [...helpers, ...order.filter(id => !required.has(id))];
  return {states,order,families:[...chosen],groupAddons};
}


// src/frontend.ts
var SETTING_KEY = "personaAddonOrganizer:v1";
var UNGROUPED_KEY = "__ungrouped__";
var CSS = `
  .pao-library-root{display:grid!important;grid-template-columns:180px minmax(0,1fr);gap:10px!important;align-items:start;isolation:isolate}.pao-library-root>*{min-width:0;box-sizing:border-box}.pao-library-hidden{display:none!important}.pao-library-bar{grid-column:1/-1;grid-row:1;order:-4000!important;display:flex;gap:6px;align-items:center}.pao-library-search{flex:1;min-width:0}.pao-library-nav{grid-column:1;grid-row:2/span 2;order:-3000!important;display:flex;flex-direction:column;gap:3px;border-right:1px solid var(--lumiverse-border);padding-right:8px;min-width:0}.pao-library-inspector{grid-column:2;grid-row:2/span 2;order:-2000!important;min-width:0}.pao-library-inspector.pao-library-addon-open{grid-row:2}.pao-library-root>[data-pao-library-card="true"]{grid-column:2;grid-row:3;order:-1000!important;min-width:0;margin:0!important}.pao-library-native-add{display:none!important}.pao-library-nav button{display:flex;align-items:center;gap:6px;width:100%;text-align:left;min-height:34px;overflow-wrap:anywhere;border-color:transparent;background:transparent}.pao-library-nav button[aria-current="true"]{border-color:var(--lumiverse-primary);background:var(--lumiverse-primary-015,var(--lumiverse-fill-subtle));color:var(--lumiverse-primary)}.pao-library-nav .pao-library-child{padding-left:22px}.pao-library-nav-label{flex:1;min-width:0}.pao-library-title{display:flex;gap:7px;align-items:center;margin-bottom:5px}.pao-library-title strong{flex:1;font-size:13px;overflow-wrap:anywhere}.pao-library-path{font-size:10px;color:var(--lumiverse-text-dim);margin-bottom:10px}.pao-library-tabs{display:flex;gap:4px;margin-bottom:12px;flex-wrap:wrap}.pao-library-tabs button{flex:1;min-height:30px}.pao-library-tabs button[aria-pressed="true"]{border-color:var(--lumiverse-primary);color:var(--lumiverse-primary);background:var(--lumiverse-primary-015,var(--lumiverse-fill-subtle))}.pao-library-choice{display:flex;align-items:center;gap:7px;width:100%;text-align:left;min-height:38px;border:0;border-bottom:1px solid var(--lumiverse-border);border-radius:0;background:transparent;color:var(--lumiverse-text);font:inherit;font-size:12px;padding:8px 4px;cursor:pointer}.pao-library-choice span:first-child{flex:1}.pao-library-back{display:none}.pao-library-inspector .pao-group-options{border:0;padding:0}.pao-library-inspector .pao-group-options>summary{display:none}.pao-library-inspector .pao-group-options-body{padding:0}.pao-library-inspector .pao-group-heading{padding:5px 0;flex-wrap:wrap}.pao-library-inspector .pao-collapse{display:none}.pao-library-inspector .pao-group-heading .pao-input{width:100%;min-width:0}.pao-library-management{grid-column:2;grid-row:2/span 2;order:-2000!important}.pao-library-management .pao-editor-tools{border:0;background:transparent;padding:0}.pao-library-management .pao-editor-tools>.pao-editor-title,.pao-library-management .pao-editor-tools>.pao-help{display:none}.pao-library-management .pao-add-group{flex-direction:column}.pao-library-management .pao-add-group .pao-input{width:100%}.pao-library-management .pao-category-row{flex-wrap:wrap}.pao-library-management .pao-category-row>.pao-input{flex-basis:100%}.pao-library-empty{padding:16px 0;color:var(--lumiverse-text-dim);font-size:12px}
  .pao-compact-picker .pao-chat-bulk,.pao-compact-picker .pao-category-chip{display:none!important}.pao-compact-controls{display:flex;gap:6px;align-items:center;padding:5px 8px;order:1;position:sticky;top:0;background:var(--lumiverse-bg-elevated,var(--lumiverse-bg));z-index:2}.pao-compact-controls .pao-select{flex:1;min-width:0;width:0;max-width:none;min-height:30px}.pao-compact-picker .pao-chat-group{padding:6px 10px;font-size:10px}.pao-compact-picker .pao-category-filters{display:none!important}.pao-compact-picker .pao-variant-choice{padding:7px 10px}.pao-compact-picker{max-height:260px!important;overflow-y:auto!important;min-height:0!important}.pao-compact-actions{position:relative}.pao-compact-menu{display:flex;flex-direction:column;gap:4px;padding:6px 8px;order:3;background:var(--lumiverse-bg-elevated,var(--lumiverse-bg));border-bottom:1px solid var(--lumiverse-border)}.pao-compact-menu .pao-chat-bulk{display:flex!important}.pao-compact-menu[hidden]{display:none!important}
  @media(max-width:600px){.pao-library-root{grid-template-columns:minmax(0,1fr)!important;gap:8px!important}.pao-library-nav{grid-column:1;grid-row:2;order:-3000!important;border:0;padding:0}.pao-library-root:not(.pao-library-browsing)>.pao-library-nav{display:none}.pao-library-browsing>.pao-library-inspector,.pao-library-browsing>.pao-library-management,.pao-library-browsing>[data-pao-library-card]{display:none!important}.pao-library-inspector,.pao-library-management{grid-column:1!important;grid-row:2!important}.pao-library-root>[data-pao-library-card="true"]{grid-column:1;grid-row:3}.pao-library-back{display:inline-block}.pao-library-bar .pao-input{font-size:16px}.pao-library-inspector textarea,.pao-library-inspector input,.pao-library-inspector select{font-size:16px}.pao-library-nav button,.pao-library-choice{min-height:44px}.pao-library-tabs button,.pao-library-title button{min-height:36px}.pao-compact-controls .pao-select{font-size:16px;min-height:36px}.pao-compact-picker{max-height:220px!important}}
  .pao-group-text-native-hidden{display:none!important}.pao-group-text{width:100%;min-height:100px;resize:vertical;padding:8px;border:1px solid var(--lumiverse-border);border-radius:6px;background:var(--lumiverse-bg-elevated,var(--lumiverse-bg));color:var(--lumiverse-text);font:inherit;font-size:12px;line-height:1.6;box-sizing:border-box}.pao-group-text-status{font-size:10px;color:var(--lumiverse-text-dim);white-space:pre-wrap}
  [data-pao-addon-id] .pao-order,[data-pao-addon-id] [class*="_addonDragHandle_"]{display:none!important}

  .pao-version-native-hidden{display:none!important}.pao-version-tree,.pao-version-add{margin-top:7px;border:1px solid var(--lumiverse-border);border-radius:7px;padding:6px 8px;color:var(--lumiverse-text);font-size:11px}.pao-version-tree>summary,.pao-version-add>summary{cursor:pointer;font-weight:600}.pao-version-tree-body,.pao-version-fields{display:flex;flex-direction:column;gap:7px;padding-top:8px}.pao-version-node{display:flex;flex-direction:column;gap:6px;padding:8px;border-left:3px solid var(--lumiverse-primary);border-radius:5px;background:var(--lumiverse-bg-elevated);min-width:0}.pao-version-heading{display:flex;gap:6px;align-items:center}.pao-version-heading>.pao-input{flex:1;min-width:0}.pao-version-heading>.pao-help{white-space:nowrap}.pao-version-thumb{width:32px;height:32px;object-fit:cover;border-radius:5px;flex:0 0 32px}.pao-version-file{max-width:100%;width:100%;font:inherit;color:inherit}.pao-version-node>.pao-select,.pao-version-fields>.pao-select{width:100%;max-width:100%;min-width:0}

  .pao-direct-category-heading{display:flex;align-items:center;gap:6px;width:100%;padding:8px 10px;font:inherit;font-size:11px;font-weight:700;text-align:left;color:var(--lumiverse-primary);background:transparent;border:0;border-bottom:1px solid var(--lumiverse-border);cursor:pointer}.pao-direct-category-heading:focus-visible{outline:2px solid var(--lumiverse-primary);outline-offset:2px}.pao-addon-category{width:100%}
  .pao-bulk-groups{display:flex;flex-wrap:wrap;gap:6px;padding:4px 0}
  .pao-group-options,.pao-variant-config{font-size:11px;color:var(--lumiverse-text);border:1px solid var(--lumiverse-border);border-radius:7px;padding:6px 8px}.pao-group-options summary,.pao-variant-config summary{cursor:pointer;font-weight:600}.pao-group-options-body,.pao-variant-fields{display:flex;flex-direction:column;gap:7px;padding-top:8px}.pao-option-label{display:flex;flex-direction:column;gap:4px;font-size:11px}.pao-avatar-tools{display:flex;flex-wrap:wrap;gap:5px}.pao-avatar-tools>.pao-select{flex:1 1 130px;max-width:100%}.pao-variant-hidden{display:none!important}.pao-variant-choice{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:8px 12px;border:0;background:transparent;color:var(--lumiverse-text);font:inherit;font-size:12px;text-align:left;cursor:pointer}.pao-variant-choice[aria-pressed="true"]{background:var(--lumiverse-primary-015,var(--lumiverse-fill-subtle));color:var(--lumiverse-primary)}.pao-variant-choice:disabled{opacity:.5;cursor:default}.pao-variant-state{font-size:10px;color:var(--lumiverse-text-dim)}.pao-choice-status{padding:7px 10px;font-size:11px;color:var(--lumiverse-text-dim)}

  .pao-editor-tools{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--lumiverse-border);border-radius:10px;background:var(--lumiverse-fill-subtle);color:var(--lumiverse-text)}.pao-editor-title{font-size:12px;font-weight:700}.pao-help,.pao-status,.pao-empty{font-size:10.5px;line-height:1.4;color:var(--lumiverse-text-dim)}.pao-add-group{display:flex;gap:6px}.pao-input,.pao-select{min-width:0;border:1px solid var(--lumiverse-border);border-radius:6px;background:var(--lumiverse-bg);color:var(--lumiverse-text);font:inherit;font-size:11px;padding:6px 8px;outline:none}.pao-input{width:100%}.pao-input:focus,.pao-select:focus{border-color:var(--lumiverse-primary)}.pao-btn{border:1px solid var(--lumiverse-border);border-radius:6px;background:var(--lumiverse-bg-elevated);color:var(--lumiverse-text);font:inherit;font-size:10.5px;padding:5px 8px;cursor:pointer}.pao-btn:hover{border-color:var(--lumiverse-primary)}.pao-btn:disabled{opacity:.35;cursor:default}.pao-btn-primary{border-color:var(--lumiverse-primary);background:var(--lumiverse-primary);color:var(--lumiverse-primary-contrast,#fff)}.pao-btn-danger{color:var(--lumiverse-danger,#d66)}.pao-icon{width:25px;height:25px;padding:0}.pao-collapse{font-size:12px;flex:0 0 25px}.pao-bind-section{display:flex;flex-direction:column;gap:6px;margin-top:4px;padding-top:9px;border-top:1px solid var(--lumiverse-border)}.pao-profile-bind{display:flex;flex-direction:column;gap:6px;margin-top:4px;padding-top:9px;border-top:1px solid var(--lumiverse-border)}.pao-character-bind-row{display:flex;align-items:center;gap:7px;color:var(--lumiverse-text-dim);font-size:11px}.pao-character-bind-button{width:28px;height:28px;padding:0;flex:0 0 28px}.pao-character-select{flex:1}.pao-character-bind-label{max-width:42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pao-character-bind-button.pao-bound{border-color:var(--lumiverse-primary);color:var(--lumiverse-primary);background:var(--lumiverse-primary-015)}.pao-character-bind-label.pao-bound{color:var(--lumiverse-primary)}.pao-bind-title{font-size:11px;font-weight:700}.pao-bind-add{display:grid;grid-template-columns:minmax(110px,1fr) minmax(110px,1fr) auto;gap:6px}.pao-bind-rules{display:flex;flex-direction:column;gap:4px}.pao-bind-rule{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto;align-items:center;gap:6px;padding:5px 7px;border:1px solid var(--lumiverse-border);border-radius:7px;background:var(--lumiverse-bg)}.pao-bind-value{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px}.pao-bind-arrow{color:var(--lumiverse-text-dim)}.pao-group-heading{display:flex;align-items:center;gap:6px;padding:7px 9px;border-bottom:1px solid var(--lumiverse-border);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--lumiverse-primary)}.pao-group-heading .pao-input{font-weight:700;text-transform:none}.pao-group-heading-actions{display:flex;gap:3px;margin-left:auto}.pao-card-controls{display:flex;flex-direction:column;gap:6px;padding-top:7px;border-top:1px dashed var(--lumiverse-border)}.pao-card-row{display:grid;grid-template-columns:minmax(110px,1fr) auto;gap:6px;align-items:center}.pao-order{display:flex;gap:3px}.pao-rule-label{font-size:10px;color:var(--lumiverse-text-dim)}.pao-chips{display:flex;flex-wrap:wrap;gap:4px}.pao-chip{display:inline-flex;align-items:center;gap:3px;border:1px solid var(--lumiverse-primary);border-radius:999px;color:var(--lumiverse-primary);font-size:10px;padding:3px 6px}.pao-chip button{border:0;background:none;color:inherit;padding:0;cursor:pointer}.pao-tag-add{display:flex;gap:5px}.pao-tag-add .pao-input{padding:5px 7px}.pao-native-section-hidden,.pao-collapsed-item{display:none!important}.pao-chat-group{width:100%;display:flex;align-items:center;gap:7px;padding:7px 10px 3px;border:0;border-top:1px solid var(--lumiverse-border);background:transparent;font:inherit;font-size:10px;font-weight:700;text-align:left;text-transform:uppercase;letter-spacing:.05em;color:var(--lumiverse-primary);cursor:pointer}.pao-chat-arrow{width:12px;text-align:center}
  .pao-category-manager{display:flex;flex-direction:column;gap:6px;border-bottom:1px solid var(--lumiverse-border);padding-bottom:9px}.pao-category-create{display:flex;gap:6px}.pao-category-row{display:flex;gap:4px;align-items:center}.pao-category-row>.pao-input{flex:1}.pao-group-category{max-width:150px;font-size:10px}.pao-category-filters{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:5px;padding:8px 9px;order:1;background:var(--lumiverse-bg-elevated,var(--lumiverse-bg));border-bottom:1px solid var(--lumiverse-border)}.pao-category-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;border:1px solid var(--lumiverse-border);border-radius:999px;background:transparent;color:var(--lumiverse-text-dim);font:inherit;font-size:10px;line-height:1.3;padding:4px 8px;cursor:pointer;overflow-wrap:anywhere}.pao-category-chip[aria-pressed="true"]{border-color:var(--lumiverse-primary);background:var(--lumiverse-primary-015,var(--lumiverse-fill-subtle));color:var(--lumiverse-primary)}.pao-chat-category{display:flex;align-items:center;gap:6px;padding:9px 10px 5px;border:0;background:var(--lumiverse-bg-elevated,var(--lumiverse-bg));color:var(--lumiverse-text-dim);font:inherit;font-size:10px;font-weight:700;text-transform:uppercase;text-align:left;cursor:pointer}.pao-category-dot{width:7px;height:7px;border-radius:50%;background:var(--lumiverse-primary);flex:0 0 auto}.pao-category-count{margin-left:auto;font-weight:400}.pao-category-hidden{display:none!important}.pao-chat-group.pao-nested-group{padding-left:20px;font-size:10px}.pao-chat-addon-nested{padding-left:28px!important}
  .pao-group-heading .pao-input{width:auto;min-width:90px;flex:1 1 110px}.pao-group-category{flex:0 1 140px;min-width:110px}.pao-group-heading-actions{flex-wrap:nowrap}.pao-add-group{flex-wrap:wrap}.pao-add-group .pao-input{flex:1;min-width:90px;width:auto}.pao-add-group .pao-btn,.pao-category-create .pao-btn{white-space:nowrap;flex:0 0 auto}
  @media(max-width:600px){.pao-editor-tools{padding:8px}.pao-bind-add{grid-template-columns:1fr}.pao-card-row{grid-template-columns:1fr}.pao-order{justify-content:flex-start}.pao-group-heading{flex-wrap:wrap}.pao-group-heading-actions{margin-left:0}}
`;
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className)
    element.className = className;
  if (text !== undefined)
    element.textContent = text;
  return element;
}
async function fetchJson(path, init) {
  const response = await fetch(path, { credentials: "same-origin", headers: { Accept: "application/json", ...typeof init?.body === "string" ? { "Content-Type": "application/json" } : {} }, ...init });
  if (!response.ok)
    throw new Error(`Lumiverse returned ${response.status}`);
  return await response.json();
}
async function listAll(path) {
  const result = [];
  let offset = 0;
  for (;; ) {
    const raw = await fetchJson(`${path}${path.includes("?") ? "&" : "?"}limit=200&offset=${offset}`);
    if (Array.isArray(raw))
      return [...result, ...raw];
    const record = raw && typeof raw === "object" ? raw : {};
    const rows = ["data", "items", "personas", "addons", "results"].map((key) => record[key]).find(Array.isArray);
    if (!rows)
      throw new Error(`Unexpected list response from ${path}`);
    result.push(...rows);
    offset += rows.length;
    const total = typeof record.total === "number" ? record.total : offset;
    if (!rows.length || offset >= total)
      return result;
  }
}
function personaAddons(persona, globals) {
  const local = Array.isArray(persona.metadata?.addons) ? persona.metadata.addons : [];
  const refs = Array.isArray(persona.metadata?.attached_global_addons) ? persona.metadata.attached_global_addons : [];
  const globalById = new Map(globals.map((addon) => [addon.id, addon]));
  return [...local.map((addon) => ({ id: addon.id, label: addon.label || "Untitled add-on", enabled: addon.enabled, avatar_image_id: addon.avatar_image_id, avatar_crop_image_id: addon.avatar_crop_image_id, global: false })), ...refs.map((ref) => ({ id: ref.id, label: globalById.get(ref.id)?.label || "Missing global add-on", enabled: ref.enabled, avatar_image_id: ref.avatar_image_id, avatar_crop_image_id: ref.avatar_crop_image_id, global: true }))];
}
function currentChatId() {
  const mount = document.querySelector('[data-spindle-mount="chat_composer_above"][data-spindle-scope^="chat:"]');
  return mount?.dataset.spindleScope?.split(":")[1] || null;
}
function addonLabelFromChatButton(button) {
  const main = button.querySelector('[class*="_personaMain_"]');
  const spans = main ? [...main.querySelectorAll("span")] : [];
  return spans.at(-1)?.textContent?.trim() || "";
}
// Optional read-only message bookplate. Reuses the extension's existing scan;
// no additional observer, timer, popup, or message/persona writes.
function createUserPersonaDetails(ctx, { getPersonas = () => [], activePersona = () => '', fetchDetail = id => fetchJson(`/api/v1/personas/${encodeURIComponent(id)}`) } = {}) {
  const records = new Map(), cache = new Map();
  let stopped = false, revision = 0;
  const identify = root => {
    if (root.dataset.personaId) return root.dataset.personaId;
    const src = root.querySelector('[class*="_headerLeft_"] > [class*="_avatar_"] img')?.getAttribute('src') || '';
    const match = src.match(/\/api\/v1\/personas\/([^/?#]+)\/avatar(?:[/?#]|$)/);
    if (match) { try { return decodeURIComponent(match[1]); } catch { return ''; } }
    return activePersona() || '';
  };
  const enabled = root => typeof getComputedStyle === 'function' && getComputedStyle(root).getPropertyValue('--ag-user-persona-details').trim() === '1';
  const write = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const remove = record => { record.wrapper.removeEventListener('click', record.onClick); ctx.dom.uninject(record.wrapper); };
  const detail = id => {
    const saved = getPersonas().find(p => p.id === id);
    if (saved && typeof saved.title === 'string' && typeof saved.description === 'string') return Promise.resolve(saved);
    if (!cache.has(id)) {
      const request = Promise.resolve().then(() => fetchDetail(id)).then(value => {
        if (value?.id !== id) throw new Error('Persona identity changed');
        return value;
      });
      cache.set(id, request);
      if (cache.size > 32) cache.delete(cache.keys().next().value);
    }
    return cache.get(id);
  };
  const load = async record => {
    const version = revision;
    try {
      const persona = await detail(record.id);
      if (stopped || version !== revision || records.get(record.root) !== record || !record.wrapper.isConnected || identify(record.root) !== record.id) return;
      const title = typeof persona.title === 'string' ? persona.title.trim() : '';
      write(record.title, title);
      if (record.title.hidden !== !title) record.title.hidden = !title;
      write(record.body, typeof persona.description === 'string' && persona.description.trim() ? persona.description : 'No persona description.');
    } catch {
      if (!stopped && version === revision && records.get(record.root) === record && record.wrapper.isConnected)
        write(record.body, 'Could not load the persona description.');
    }
  };
  const scan = () => {
    if (stopped) return;
    for (const [root, record] of records) {
      if (!root.isConnected || !record.wrapper.isConnected || !enabled(root) || identify(root) !== record.id) {
        remove(record); records.delete(root);
      }
    }
    for (const root of document.querySelectorAll(':is([data-component="BubbleMessage"],[data-component="MinimalMessage"])[data-part="user"]')) {
      if (records.has(root) || !enabled(root)) continue;
      const id = identify(root), meta = root.querySelector('[class*="_headerLeft_"] > [class*="_metaWrap_"]');
      if (!id || !meta) continue;
      const wrapper = ctx.dom.inject(meta, '<div class="pao-persona-tagline" hidden></div><details class="pao-persona-dreaming"><summary>Dreaming of</summary><div class="pao-persona-description" role="region" aria-label="Persona description">Loading persona description…</div></details>', 'beforeend');
      wrapper.classList.add('pao-message-persona-host');
      const record = { root, id, wrapper, title: wrapper.querySelector('.pao-persona-tagline'), body: wrapper.querySelector('.pao-persona-description'), onClick: event => event.stopPropagation() };
      wrapper.addEventListener('click', record.onClick); records.set(root, record); void load(record);
    }
  };
  return { scan, invalidate(id) {
    revision++;
    if (id) cache.delete(id); else cache.clear();
    for (const record of records.values()) void load(record);
  }, destroy() {
    stopped = true; revision++;
    for (const record of records.values()) remove(record);
    records.clear(); cache.clear();
  } };
}
function setup(ctx) {
  const makeId = (prefix) => `${prefix}-${ctx.uuid.v4()}`;
  const disposers = [ctx.dom.addStyle(CSS)];
  let settings = structuredClone(EMPTY_SETTINGS), personas = [], globals = [], characters = [], characterTags = [], activePersonaId = "", characterPersonaBindings = {};
  let saveChain = Promise.resolve(), automationBusy = false, lastAutomationSignature = "", scanQueued = false, destroyed = false;
  // Local edits own the layout until their newest queued write succeeds.
  let settingsRevision = 0, settingsDirty = false, refreshRevision = 0;
  const editorControllers = new Map;
  const editorSectionStates = new WeakMap();
  const expandedEditorOptions = new Set;
  const chatControllers = new Map;
  const profileControllers = new Map;
  const chatCategoryFilters = new Map;
  const chatSnapshots = new Map;
  const pendingChatReads = new Set;
  let messagePersonaDetails = null;
  let choiceChain = Promise.resolve(), choicePending = 0;
  const notice = message => document.dispatchEvent(new CustomEvent("pao:settings-saved", { detail: message }));
  const adoptPersona = updated => { personas = personas.map(persona => persona.id === updated.id ? updated : persona); messagePersonaDetails?.invalidate(updated.id); };
  const avatarEndpoint = (personaId, addonId) => `/api/v1/personas/${encodeURIComponent(personaId)}/addons/${encodeURIComponent(addonId)}/avatar`;
  let versionEditing = false, avatarUiChain = Promise.resolve();
  let groupTextChain = Promise.resolve(), textOrderTimer;
  const groupTextDrafts = new Map();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const waitFor = async (read, message, timeout = 12000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) { if (destroyed) throw new Error('The extension was closed.'); const value = await read(); if (value) return value; await pause(150); }
    throw new Error(message);
  };
  const nativeCardFor = (personaId, addonId) => [...document.querySelectorAll('[data-pao-addon-id]')].find(card => card.dataset.paoAddonId === addonId && card.dataset.paoPersonaId === personaId);
  const freshPersona = async personaId => { const result = await fetchJson(`/api/v1/personas/${encodeURIComponent(personaId)}`); adoptPersona(result); return result; };
  const waitForNativeDraft = async personaId => {
    return await waitFor(async () => {
      const latest = await freshPersona(personaId), records = [...(latest.metadata?.addons || []), ...(latest.metadata?.attached_global_addons || [])];
      for (const card of document.querySelectorAll('[data-pao-addon-id]')) {
        if (card.dataset.paoPersonaId !== personaId) continue;
        const item = records.find(item => item.id === card.dataset.paoAddonId); if (!item) continue;
        const label = card.querySelector('input[class*="_addonLabelInput_"]'), content = card.querySelector('textarea[class*="_addonContent_"]'), outlet = card.querySelector('input[class*="_outletInput_"]'), toggle = card.querySelector('button[class*="_addonToggle_"]');
        if (label && label.value !== (item.label || '')) return null;
        if (content && content.value !== (item.content || '')) return null;
        if (outlet && outlet.value !== (item.outlet_name || '')) return null;
        if (toggle && [...toggle.classList].some(name => /_addonToggleActive(?:Global)?_/.test(name)) !== (item.enabled === true)) return null;
      }
      return latest;
    }, 'Wait for the native add-on edits to finish saving, then try again.');
  };
  const textKey = (personaId, groupId) => personaId + ':' + groupId;
  const reportGroupText = (key, text) => {
    const record = groupTextDrafts.get(key); if (record) record.status = text;
    for (const node of document.querySelectorAll('[data-pao-text-status]')) if (node.dataset.paoTextStatus === key) node.textContent = text;
  };
  const setNativeValue = (field, value) => {
    const prototype = field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (setter) setter.call(field, value); else field.value = value;
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
    field.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const ensureGroupTextOrder = async personaId => {
    const layout = layoutFor(personaId); if (!groupTextIds(layout).size) return;
    const latest = await freshPersona(personaId), addons = latest.metadata?.addons || [], ordered = orderGroupTextAddons(layout, addons);
    if (addons.every((addon, index) => addon.sort_order === ordered[index].sort_order && (addon.outlet_name || '') === (ordered[index].outlet_name || ''))) return;
    adoptPersona(await fetchJson(`/api/v1/personas/${encodeURIComponent(personaId)}`, { method: 'PUT', body: JSON.stringify({ metadata: { ...latest.metadata, addons: ordered } }) }));
  };
  const reconcileGroupText = async personaId => {
    const context = await resolveChatContext();
    if (context && context.persona.id === personaId && currentChatId() === context.chat.id) {
      const metadata = context.chat.metadata || {};
      const plan = planAddonChoice(layoutFor(personaId), context.addons, metadata.persona_addon_states?.[personaId], metadata.persona_addon_toggle_order?.[personaId], metadata.pao_variant_choices?.[personaId], { reconcile: true }, metadata.pao_group_addons?.[personaId]);
      await commitChoicePlan(context, plan);
    }
  };
  const saveGroupText = (body, personaId, groupId, value) => {
    const task = groupTextChain.catch(() => {}).then(async () => {
      const key = textKey(personaId, groupId);
      let group = layoutFor(personaId).groups.find(item => item.id === groupId);
      if (!group) throw new Error('This group no longer exists.');
      mutateLayout(personaId, draft => { const target = draft.groups.find(item => item.id === groupId); if (target) target.text = value; }, 'Group text saved');
      await saveChain; if (settingsDirty) throw new Error('Group text settings could not be saved. Your text is still in the field.');
      versionEditing = true;
      try {
        const initial = await waitForNativeDraft(personaId);
        const label = 'Group text · ' + group.name + ' [' + group.id + ']';
        let addon = (initial.metadata?.addons || []).find(item => item.id === group.textAddonId) || (initial.metadata?.addons || []).find(item => typeof item.label === 'string' && item.label.startsWith('Group text · ') && item.label.endsWith('[' + group.id + ']') && item.enabled === false);
        if (!addon && !value.trim()) { await ensureGroupTextOrder(personaId); await reconcileGroupText(personaId); const draft = groupTextDrafts.get(key); if (draft?.value === value) draft.saved = value; return; }
        if (body?.isConnected) {
          let card = addon ? nativeCardFor(personaId, addon.id) : null;
          if (!addon) {
            const add = body.querySelector('button[class*="_sectionAddBtn_"]');
            if (!add || add.disabled) throw new Error('Group text is saved. Reopen the native Add-Ons editor and use Save group text to finish adding it.');
            const before = new Set(body.querySelectorAll('input[class*="_addonLabelInput_"]'));
            add.click();
            const input = await waitFor(() => [...body.querySelectorAll('input[class*="_addonLabelInput_"]')].find(item => !before.has(item)), 'The group text add-on could not be created.');
            card = input.closest('[class*="_addonCard_"]');
            setNativeValue(input, label); await paint();
            const toggle = card.querySelector('button[class*="_addonToggle_"]');
            if (toggle && [...toggle.classList].some(name => name.includes('_addonToggleActive_'))) { toggle.click(); await paint(); }
          }
          if (!card) throw new Error('Group text is saved. Reopen this persona’s Add-Ons editor to finish syncing it.');
          const nativeToggle = card.querySelector('button[class*="_addonToggle_"]');
          if (nativeToggle && [...nativeToggle.classList].some(name => name.includes('_addonToggleActive_'))) { nativeToggle.click(); await paint(); }
          const field = card.querySelector('textarea[class*="_addonContent_"]');
          if (!field) throw new Error('The native group text field is unavailable. Reopen Add-Ons and retry.');
          setNativeValue(field, value); await paint();
          const updated = await waitFor(async () => {
            const next = await freshPersona(personaId);
            return next.metadata?.addons?.some(item => (addon ? item.id === addon.id : item.label === label) && item.content === value && item.enabled === false) ? next : null;
          }, 'Group text has not finished saving. Your text is kept; use Save group text to retry.');
          addon = updated.metadata.addons.find(item => addon ? item.id === addon.id : item.label === label);
          card.dataset.paoAddonId = addon.id; card.dataset.paoPersonaId = personaId;
          card.classList.add('pao-group-text-native-hidden');
        } else {
          // A blur save can finish after the editor closes. Read and merge the
          // latest metadata, preserving all ordinary add-ons and persona fields.
          await pause(400);
          const latest = await freshPersona(personaId);
          addon = (latest.metadata?.addons || []).find(item => item.id === addon?.id) || { id: ctx.uuid.v4(), label, enabled: false, sort_order: 0 };
          const rows = (latest.metadata?.addons || []).filter(item => item.id !== addon.id);
          addon = { ...addon, content: value, enabled: false, outlet_name: '' };
          adoptPersona(await fetchJson(`/api/v1/personas/${encodeURIComponent(personaId)}`, { method: 'PUT', body: JSON.stringify({ metadata: { ...latest.metadata, addons: [...rows, addon] } }) }));
        }
        mutateLayout(personaId, draft => { const target = draft.groups.find(item => item.id === groupId); if (target) { target.textAddonId = addon.id; target.baseAddonId = addon.id; } }, 'Group text add-on saved');
        await saveChain; if (settingsDirty) throw new Error('The group text was saved, but its group link needs saving again.');
        await ensureGroupTextOrder(personaId);
      } finally { versionEditing = false; queueScan(); }
      await reconcileGroupText(personaId);
      const record = groupTextDrafts.get(key); if (record?.value === value) record.saved = value;
    });
    groupTextChain = task.catch(() => {}); return task;
  };
  const flushGroupText = key => {
    const record = groupTextDrafts.get(key); if (!record) return;
    clearTimeout(record.timer); record.timer = undefined;
    if (record.running) return record.promise.then(() => record.saved === record.value ? undefined : flushGroupText(key));
    if (record.saved === record.value) { reportGroupText(key, 'Saved'); return; }
    const value = record.value; record.running = true; reportGroupText(key, 'Saving…');
    record.promise = saveGroupText(record.body, record.personaId, record.groupId, value).then(() => reportGroupText(key, record.value === value ? 'Saved' : 'Saving latest text…')).catch(error => reportGroupText(key, error.message + ' Use Save group text to retry.')).finally(() => {
      record.running = false;
      if (!destroyed && record.value !== value) return flushGroupText(key);
    });
    return record.promise;
  };
  const captureTextFocus = body => {
    const field = document.activeElement;
    return field?.matches?.('.pao-group-text') && body.contains(field) ? { key: field.dataset.paoTextKey, start: field.selectionStart, end: field.selectionEnd } : null;
  };
  const restoreTextFocus = (body, focus) => {
    if (!focus) return;
    const field = [...body.querySelectorAll('.pao-group-text')].find(item => item.dataset.paoTextKey === focus.key);
    if (field) { field.focus({ preventScroll: true }); field.setSelectionRange?.(focus.start, focus.end); }
  };
  const nativeImageBusy = personaId => [...document.querySelectorAll('[data-pao-addon-id]')].some(card => card.dataset.paoPersonaId === personaId && card.querySelector('button[class*="_addonAvatarBtn_"]:disabled'));
  const uploadVersionImage = (personaId, addonId, file, expectedImageId) => {
    const task = avatarUiChain.then(async () => {
      const card = nativeCardFor(personaId, addonId), input = card?.querySelector('input[type="file"][class*="_avatarFileInput_"]');
      if (!input || typeof window.DataTransfer !== 'function') {
        const form = new FormData(); form.append('avatar', file);
        const updated = await fetchJson(avatarEndpoint(personaId, addonId), { method: 'POST', body: form }); adoptPersona(updated); return updated;
      }
      const before = await waitForNativeDraft(personaId), old = personaAddons(before, globals).find(item => item.id === addonId);
      if (expectedImageId && (old?.avatar_crop_image_id || old?.avatar_image_id) === expectedImageId && card.querySelector('img[class*="_addonAvatarThumb_"]')?.src.includes(expectedImageId)) return before;
      await waitFor(() => !nativeImageBusy(personaId), 'Another avatar upload is still running.');
      const transfer = new window.DataTransfer(); transfer.items.add(file); input.files = transfer.files;
      input.dispatchEvent(new window.Event('change', { bubbles: true })); await paint();
      return await waitFor(async () => {
        const updated = await freshPersona(personaId), current = personaAddons(updated, globals).find(item => item.id === addonId);
        if (!current?.avatar_image_id || nativeImageBusy(personaId)) return null;
        if (current.avatar_image_id !== old?.avatar_image_id || (expectedImageId && (current.avatar_crop_image_id || current.avatar_image_id) === expectedImageId)) { await paint(); return updated; }
        return null;
      }, 'The image upload was not confirmed. Check Lumiverse’s upload message and try again.', 60000);
    });
    avatarUiChain = task.catch(() => {}); return task;
  };
  const removeVersionImage = (personaId, addonId) => {
    const task = avatarUiChain.then(async () => {
      const card = nativeCardFor(personaId, addonId), button = card?.querySelector('button[class*="_addonAvatarRemoveBtn_"]');
      if (!button) { const updated = await fetchJson(avatarEndpoint(personaId, addonId), { method: 'DELETE' }); adoptPersona(updated); return updated; }
      await waitForNativeDraft(personaId); await waitFor(() => !nativeImageBusy(personaId), 'Another avatar upload is still running.');
      button.click(); await paint();
      return await waitFor(async () => { const updated = await freshPersona(personaId); return !personaAddons(updated, globals).find(item => item.id === addonId)?.avatar_image_id && !nativeImageBusy(personaId) ? updated : null; }, 'The image removal was not confirmed.');
    });
    avatarUiChain = task.catch(() => {}); return task;
  };
  const refreshVersionAvatar = async personaId => {
    await choiceChain;
    const context = await resolveChatContext();
    if (!context || context.persona.id !== personaId || currentChatId() !== context.chat.id) return;
    const m = context.chat.metadata || {};
    const plan = planAddonChoice(layoutFor(personaId), context.addons, m.persona_addon_states?.[personaId], m.persona_addon_toggle_order?.[personaId], m.pao_variant_choices?.[personaId], { reconcile: true }, m.pao_group_addons?.[personaId]);
    await commitChoicePlan(context, plan);
  };
  const createImageVersion = async (body, personaId, parentId, trigger, name, file) => {
    if (versionEditing) throw new Error('Finish the current version operation first.');
    if (!trigger) throw new Error('Choose the additional add-on or choice for this sub-version.');
    const parentGroup = parentId.startsWith('group:') ? layoutFor(personaId).groups.find(group => 'group:' + group.id === parentId) : null;
    const parent = parentGroup ? { label: parentGroup.name } : addonsFor(personaId).find(addon => addon.id === parentId);
    if (!parent || trigger === 'addon:' + parentId) throw new Error('Choose a different additional add-on.');
    const layout = layoutFor(personaId);
    if (Object.values(layout.variants).some(rule => rule.automatic && rule.parentId === parentId && conditionsFor(rule).includes(trigger))) throw new Error('This parent already has a sub-version for that additional choice.');
    versionEditing = true;
    try {
      await saveChain; const initial = await waitForNativeDraft(personaId), beforeIds = new Set((initial.metadata?.addons || []).map(addon => addon.id));
      const add = body.querySelector('button[class*="_sectionAddBtn_"]');
      if (!body.isConnected || !add || add.disabled) throw new Error('Open this persona’s native Add-Ons editor to create a sub-version.');
      const beforeInputs = new Set(body.querySelectorAll('input[class*="_addonLabelInput_"]'));
      add.click();
      const input = await waitFor(() => [...body.querySelectorAll('input[class*="_addonLabelInput_"]')].find(input => !beforeInputs.has(input)), 'The native add-on could not be created.');
      const card = input.closest('[class*="_addonCard_"]'); card?.classList.add('pao-version-native-hidden');
      const label = (name.trim() || parent.label + ' · ' + trigger.replace(/^(addon|family|group):/, '')).slice(0, 120);
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(input, label); else input.value = label;
      input.dispatchEvent(new window.Event('input', { bubbles: true })); await paint();
      const toggle = card?.querySelector('button[class*="_addonToggle_"]');
      if (toggle && [...toggle.classList].some(name => name.includes('_addonToggleActive_'))) { toggle.click(); await paint(); }
      const updated = await waitFor(async () => {
        const latest = await freshPersona(personaId);
        return latest.metadata?.addons?.some(addon => !beforeIds.has(addon.id) && addon.label === label && addon.enabled === false) ? latest : null;
      }, 'The new add-on did not finish saving. Check the native editor and try again.');
      const addon = updated.metadata.addons.find(addon => !beforeIds.has(addon.id) && addon.label === label && addon.enabled === false);
      card.dataset.paoAddonId = addon.id; card.dataset.paoPersonaId = personaId;
      mutateLayout(personaId, draft => {
        draft.variants[addon.id] = { family: '__avatar_version__:' + addon.id, when: parentGroup ? parentId : 'addon:' + parentId, also: [trigger], automatic: true, parentId, name: label };
        const group = parentGroup ? draft.groups.find(group => group.id === parentGroup.id) : draft.groups.find(group => group.addonIds.includes(parentId));
        if (group) { draft.ungroupedOrder = draft.ungroupedOrder.filter(id => id !== addon.id); group.addonIds.push(addon.id); }
      }, 'Sub-version created');
      await saveChain; if (settingsDirty) throw new Error('The sub-version was created but its settings could not be saved. Retry saving before adding more versions.');
      if (file) await uploadVersionImage(personaId, addon.id, file);
      return addon.id;
    } finally {
      versionEditing = false; queueScan(); void applyTagAutomation();
    }
  };
  const removeImageBranch = async (personaId, id) => {
    if (versionEditing) throw new Error('Finish the current version operation first.');
    const layout = layoutFor(personaId), remove = [], visit = (parent, seen = new Set()) => {
      if (seen.has(parent)) return; seen.add(parent);
      for (const [child, rule] of Object.entries(layout.variants)) if (rule.automatic && rule.parentId === parent) visit(child, seen);
      remove.push(parent);
    }; visit(id);
    const answer = await ctx.ui.showConfirm({ title: 'Remove image version?', message: `Remove this image-only version and its ${remove.length - 1} sub-version(s)? The original parent and extra add-ons are kept.`, variant: 'danger', confirmLabel: 'Remove branch', cancelLabel: 'Cancel' });
    if (!answer.confirmed) return;
    versionEditing = true;
    try {
      await waitForNativeDraft(personaId);
      for (const target of remove) {
        const card = nativeCardFor(personaId, target), button = card?.querySelector('button[class*="_addonDeleteBtn_"]');
        if (!button) throw new Error('Reopen the Add-Ons editor before removing this image version.');
        button.click(); await paint();
        await waitFor(async () => !(await freshPersona(personaId)).metadata?.addons?.some(addon => addon.id === target), 'The version deletion was not confirmed.');
      }
      mutateLayout(personaId, draft => { for (const target of remove) delete draft.variants[target]; }, 'Image branch removed');
      await saveChain;
    } finally { versionEditing = false; queueScan(); void applyTagAutomation(); }
  };

  const bindGroupAvatar = async (personaId, groupId, avatar, file) => {
    await saveChain;
    adoptPersona(await fetchJson(`/api/v1/personas/${encodeURIComponent(personaId)}`));
    const group = layoutFor(personaId).groups.find(item => item.id === groupId);
    if (!group?.addonIds.length) throw new Error("Add an add-on to this group first.");
    const targetIds = group.addonIds.filter(id => !layoutFor(personaId).variants[id]?.automatic);
    if (!targetIds.length) throw new Error("Add a main add-on to this group first.");
    if (targetIds.every(id => nativeCardFor(personaId, id)?.querySelector('input[type="file"][class*="_avatarFileInput_"]')) && typeof window.DataTransfer === "function") {
      const expectedImageId = file ? null : avatar.avatar_crop_image_id || avatar.image_id;
      if (!file) {
        const response = await fetch('/api/v1/images/' + encodeURIComponent(expectedImageId), { credentials: 'same-origin' });
        if (!response.ok) throw new Error('Could not read the selected avatar image.'); file = await response.blob();
      }
      const members = {};
      for (const id of targetIds) {
        const updated = await uploadVersionImage(personaId, id, file, expectedImageId);
        const addon = personaAddons(updated, globals).find(addon => addon.id === id);
        members[id] = { image_id: addon.avatar_image_id, avatar_crop_image_id: addon.avatar_crop_image_id || null };
      }
      const assigned = { ...members[targetIds[0]], members };
      mutateLayout(personaId, draft => { const target = draft.groups.find(item => item.id === groupId); if (target) target.avatar = assigned; }, 'Group avatar applied');
      await saveChain; await refreshVersionAvatar(personaId); queueScan(); return assigned;
    }
    let copied = 0;
    try {
      if (file) {
        const form = new FormData(); form.append("avatar", file);
        const updated = await fetchJson(avatarEndpoint(personaId, targetIds[0]), { method: "POST", body: form });
        adoptPersona(updated); copied++;
        const first = personaAddons(updated, globals).find(item => item.id === targetIds[0]);
        if (!first?.avatar_image_id) throw new Error("The server did not return an avatar image.");
        avatar = { image_id: first.avatar_image_id, avatar_crop_image_id: first.avatar_crop_image_id || null };
      }
      for (const id of targetIds.slice(file ? 1 : 0)) {
        adoptPersona(await fetchJson(avatarEndpoint(personaId, id), { method: "PUT", body: JSON.stringify(avatar) })); copied++;
      }
      mutateLayout(personaId, draft => { const target = draft.groups.find(item => item.id === groupId); if (target) target.avatar = avatar; }, "Group avatar applied");
      await saveChain; queueScan(); return avatar;
    } catch (error) { throw new Error(`${copied ? "Some add-ons were updated; retry to finish. " : ""}${error.message}`); }
  };
  const clearGroupAvatar = async (personaId, groupId) => {
    adoptPersona(await fetchJson(`/api/v1/personas/${encodeURIComponent(personaId)}`));
    const group = layoutFor(personaId).groups.find(item => item.id === groupId);
    if (!group?.avatar) return;
    for (const addon of addonsFor(personaId).filter(item => {
      const inherited = group.avatar.members?.[item.id] || group.avatar;
      return group.addonIds.includes(item.id) && !layoutFor(personaId).variants[item.id]?.automatic && item.avatar_image_id === inherited.image_id && (item.avatar_crop_image_id || null) === inherited.avatar_crop_image_id;
    })) await removeVersionImage(personaId, addon.id);
    mutateLayout(personaId, draft => { const target = draft.groups.find(item => item.id === groupId); if (target) delete target.avatar; }, "Group avatar cleared");
    await saveChain; await refreshVersionAvatar(personaId); queueScan();
  };
  const effectiveChatStates = (personaId, views) => {
    const chat = chatSnapshots.get(currentChatId()), binding = characterPersonaBindings[chat?.character_id];
    const boundStates = binding?.personaId === personaId ? binding.addonStates || {} : {};
    return Object.fromEntries(views.map(addon => [addon.id, chat?.metadata?.persona_addon_states?.[personaId]?.[addon.id] ?? boundStates[addon.id] ?? addon.enabled === true]));
  };
  const loadChatSnapshot = () => {
    const id = currentChatId();
    if (!id || pendingChatReads.has(id) || chatSnapshots.has(id)) return;
    pendingChatReads.add(id);
    fetchJson(`/api/v1/chats/${encodeURIComponent(id)}?messages=false`).then(chat => { if (!destroyed) { chatSnapshots.set(id, chat); queueScan(); } }).catch(() => {}).finally(() => pendingChatReads.delete(id));
  };
  const commitChoicePlan = async (context, plan) => {
    const metadata = context.chat.metadata || {}, personaId = context.persona.id, chatId = context.chat.id;
    if (destroyed || currentChatId() !== chatId) throw new Error("The active chat changed. Choose the add-on again.");
    const partial = {
      persona_addon_states: { ...metadata.persona_addon_states, [personaId]: { ...metadata.persona_addon_states?.[personaId], ...plan.states } },
      persona_addon_toggle_order: { ...metadata.persona_addon_toggle_order, [personaId]: plan.order },
      persona_addon_avatar_versions: { ...metadata.persona_addon_avatar_versions, [personaId]: ctx.uuid.v4() },
      pao_variant_choices: { ...metadata.pao_variant_choices, [personaId]: plan.families }
    };
    if (Object.keys(plan.groupAddons || {}).length || metadata.pao_group_addons?.[personaId]) partial.pao_group_addons = { ...metadata.pao_group_addons, [personaId]: plan.groupAddons || {} };
    // One server merge changes all versions and avatar precedence together.
    const updated = await fetchJson(`/api/v1/chats/${encodeURIComponent(chatId)}/metadata`, { method: "PATCH", body: JSON.stringify(partial) });
    if (!destroyed) { chatSnapshots.set(chatId, updated); queueScan(); }
    return updated;
  };
  const chooseAddon = (personaId, action) => {
    const chatId = currentChatId();
    if (!chatId) return Promise.reject(new Error("Open a chat to use conditional add-ons."));
    choicePending++;
    const task = choiceChain.then(async () => {
      if (destroyed || currentChatId() !== chatId) throw new Error("The active chat changed. Choose the add-on again.");
      await groupTextChain;
      const context = await resolveChatContext();
      if (!context || context.chat.id !== chatId || context.persona.id !== personaId || currentChatId() !== chatId) throw new Error("The active persona or chat changed. Choose the add-on again.");
      await ensureGroupTextOrder(personaId);
      const metadata = context.chat.metadata || {}, layout = layoutFor(personaId);
      const plan = planAddonChoice(layout, context.addons, metadata.persona_addon_states?.[personaId], metadata.persona_addon_toggle_order?.[personaId], metadata.pao_variant_choices?.[personaId], action, metadata.pao_group_addons?.[personaId]);
      return await commitChoicePlan(context, plan);
    });
    choiceChain = task.catch(() => {});
    return task.finally(() => { choicePending--; });
  };
  const addonsFor = (personaId) => {
    const persona = personas.find((item) => item.id === personaId);
    return persona ? personaAddons(persona, globals) : [];
  };
  const layoutFor = (personaId) => {
    const layout = normalizeLayout(settings.personas[personaId], addonsFor(personaId).map((addon) => addon.id));
    settings.personas[personaId] = layout;
    return layout;
  };
  const saveSettings = (message) => {
    const snapshot = structuredClone(settings);
    const revision = ++settingsRevision;
    settingsDirty = true;
    saveChain = saveChain.then(() => fetchJson(`/api/v1/settings/${encodeURIComponent(SETTING_KEY)}`, { method: "PUT", body: JSON.stringify({ value: snapshot }) })).then(() => {
      if (revision === settingsRevision)
        settingsDirty = false;
      lastAutomationSignature = "";
      document.dispatchEvent(new CustomEvent("pao:settings-saved", { detail: message }));
      queueScan();
      applyTagAutomation();
    }).catch(() => document.dispatchEvent(new CustomEvent("pao:settings-saved", { detail: "Save failed" })));
  };
  const mutateLayout = (personaId, mutator, message) => {
    const layout = structuredClone(layoutFor(personaId));
    mutator(layout);
    settings.personas[personaId] = normalizeLayout(layout, addonsFor(personaId).map((addon) => addon.id));
    saveSettings(message);
  };
  const addonPath = (personaId, id) => {
    const layout = layoutFor(personaId), addon = addonsFor(personaId).find(addon => addon.id === id), group = layout.groups.find(group => group.addonIds.includes(id)), category = layout.categories.find(item => item.id === (group?.categoryId || layout.addonCategories[id]));
    return [category?.name, group?.name, layout.variants[id]?.name || addon?.label || 'Missing add-on'].filter(Boolean).join(' / ');
  };
  const versionTriggerOptions = (select, personaId, exclude = []) => {
    const layout = layoutFor(personaId), empty = make('option', '', 'Choose an additional add-on or choice…'); empty.value = ''; select.append(empty);
    for (const family of variantFamilies(layout).filter(family => !family.automatic)) { const option = make('option', '', 'Choice: ' + family.name); option.value = 'family:' + family.key; select.append(option); }
    for (const addon of addonsFor(personaId).filter(addon => !exclude.includes(addon.id))) { const option = make('option', '', 'Add-on: ' + addonPath(personaId, addon.id)); option.value = 'addon:' + addon.id; select.append(option); }
    for (const group of layout.groups) { const option = make('option', '', 'Group: ' + group.name); option.value = 'group:' + group.id; select.append(option); }
  };
  const saveVersionRule = (personaId, id, update) => {
    const proposed = structuredClone(layoutFor(personaId)); update(proposed.variants[id]);
    const graph = familyResolutionOrder(proposed, variantFamilies(proposed));
    if (graph.blocked.includes(familyKey(proposed.variants[id].family))) throw new Error('That would create a circular version dependency. Choose a different parent or extra choice.');
    mutateLayout(personaId, draft => update(draft.variants[id]), 'Image version saved');
  };
  const renderVersionTree = (container, body, personaId, rootId, controller, orphan = false) => {
    const layout = layoutFor(personaId), views = addonsFor(personaId), byId = new Map(views.map(addon => [addon.id, addon]));
    const children = parent => Object.entries(layout.variants).filter(([,rule]) => rule.automatic && rule.parentId === parent);
    const descendants = (parent, seen = new Set()) => { if (seen.has(parent)) return []; seen.add(parent); return children(parent).flatMap(([id]) => [id, ...descendants(id, seen)]); };
    const rootGroup = layout.groups.find(group => 'group:' + group.id === rootId);
    const details = make('details', 'pao-version-tree'), summary = make('summary', '', orphan ? 'Unlinked image versions' : (rootGroup ? 'Group image sub-versions (' : 'Image sub-versions (') + descendants(rootId).length + ')');
    details.dataset.paoOptionKey = personaId + ':tree:' + rootId; details.open = expandedEditorOptions.has(details.dataset.paoOptionKey);
    const content = make('div', 'pao-version-tree-body');
    if (rootGroup) content.append(make('div', 'pao-help', 'Create one image version for the whole ' + rootGroup.name + ' group. It applies when any age/add-on in this group and the extra choice are selected, including ages you add later.'));
    content.append(make('div', 'pao-help', 'Each image-only sub-version needs its parent AND the additional choice. Add more levels under any version. The deepest matching image wins; descriptions are not copied.'));
    const operation = async (status, controls, run) => {
      controls.forEach(control => control.disabled = true); status.textContent = 'Saving image version…';
      try { await run(); controller.render(); }
      catch (error) { status.textContent = error.message; notice(error.message); controls.forEach(control => control.disabled = false); }
    };
    const addForm = (parentId, destination) => {
      const form = make('details', 'pao-version-add'), heading = make('summary', '', '+ Add sub-version');
      form.dataset.paoOptionKey = personaId + ':new-version:' + parentId; form.open = expandedEditorOptions.has(form.dataset.paoOptionKey);
      const fields = make('div', 'pao-version-fields'), name = make('input', 'pao-input'), trigger = make('select', 'pao-select'), image = make('input', 'pao-version-file'), save = make('button', 'pao-btn pao-btn-primary', 'Add sub-version'), status = make('div', 'pao-status');
      name.placeholder = 'Version name (optional)'; name.maxLength = 120; name.setAttribute('aria-label', 'New sub-version name for ' + parentId);
      trigger.setAttribute('aria-label', 'Additional choice for new version of ' + parentId); versionTriggerOptions(trigger, personaId, [parentId]);
      image.type = 'file'; image.accept = 'image/*'; image.setAttribute('aria-label', 'Image for new sub-version of ' + parentId);
      save.type = 'button';
      save.addEventListener('click', event => {
        event.preventDefault(); event.stopPropagation();
        if (!trigger.value) { status.textContent = 'Choose the extra add-on or choice first.'; trigger.focus(); return; }
        const display = name.value.trim() || (layout.variants[parentId]?.name || byId.get(parentId)?.label || rootGroup?.name || 'Version') + ' · ' + trigger.selectedOptions?.[0]?.textContent;
        void operation(status, [name, trigger, image, save], () => createImageVersion(body, personaId, parentId, trigger.value, display, image.files?.[0]));
      });
      fields.append(name, trigger, make('div', 'pao-help', 'Optional image. Without one, this version keeps the nearest parent image.'), image, save, status); form.append(heading, fields); destination.append(form);
    };
    const append = (parentId, depth, path = new Set()) => {
      if (path.has(parentId)) return; const seen = new Set(path); seen.add(parentId);
      for (const [id, rule] of children(parentId)) {
        const node = make('section', 'pao-version-node'), heading = make('div', 'pao-version-heading'), name = make('input', 'pao-input'), depthLabel = make('span', 'pao-help', 'Level ' + (depth + 1));
        node.dataset.paoVersionId = id; node.style.marginLeft = Math.min(depth, 3) * 8 + 'px';
        name.value = rule.name || byId.get(id)?.label || 'Image version'; name.maxLength = 120; name.setAttribute('aria-label', 'Version name for ' + id);
        const imageId = byId.get(id)?.avatar_crop_image_id || byId.get(id)?.avatar_image_id;
        if (imageId) { const image = make('img', 'pao-version-thumb'); image.alt = ''; image.src = '/api/v1/images/' + encodeURIComponent(imageId) + '?size=sm'; heading.append(image); }
        heading.append(name, depthLabel); node.append(heading);
        const trigger = make('select', 'pao-select'), parent = make('select', 'pao-select'), status = make('div', 'pao-status');
        const excluded = [id, ...descendants(id)];
        parent.setAttribute('aria-label', 'Parent version for ' + id);
        for (const group of layout.groups) { const option = make('option', '', 'Group: ' + group.name); option.value = 'group:' + group.id; parent.append(option); }
        for (const addon of views.filter(addon => !excluded.includes(addon.id))) { const option = make('option', '', addonPath(personaId, addon.id)); option.value = addon.id; parent.append(option); }
        if (!byId.has(rule.parentId) && !layout.groups.some(group => 'group:' + group.id === rule.parentId)) { const missing = make('option', '', 'Missing parent — choose another'); missing.value = rule.parentId; parent.append(missing); }
        parent.value = rule.parentId;
        trigger.setAttribute('aria-label', 'Extra choice for ' + id); versionTriggerOptions(trigger, personaId, excluded);
        const extra = rule.also?.[0] || '';
        if (extra && ![...trigger.querySelectorAll('option')].some(option => option.value === extra)) { const missing = make('option', '', 'Missing choice — choose another'); missing.value = extra; trigger.append(missing); }
        trigger.value = extra;
        const persist = (update, redraw = false) => { try { saveVersionRule(personaId, id, update); status.textContent = 'Saved'; if (redraw) controller.render(); } catch (error) { status.textContent = error.message; } };
        name.addEventListener('change', () => persist(target => target.name = name.value.trim() || 'Image version'));
        trigger.addEventListener('change', () => { if (!trigger.value) { status.textContent = 'Choose an additional requirement.'; return; } persist(target => target.also = [trigger.value]); });
        parent.addEventListener('change', () => persist(target => { target.parentId = parent.value; target.when = parent.value.startsWith('group:') ? parent.value : 'addon:' + parent.value; }, true));
        const photo = make('input', 'pao-version-file'), removePhoto = make('button', 'pao-btn', 'Remove image'), remove = make('button', 'pao-btn pao-btn-danger', 'Remove branch'), actions = make('div', 'pao-avatar-tools');
        photo.type = 'file'; photo.accept = 'image/*'; photo.setAttribute('aria-label', 'Upload image for version ' + id);
        removePhoto.type = remove.type = 'button'; removePhoto.disabled = !imageId;
        photo.addEventListener('change', () => { const file = photo.files?.[0]; if (!file) return; void operation(status, [photo, removePhoto, remove], async () => { await uploadVersionImage(personaId, id, file); await refreshVersionAvatar(personaId); }); });
        removePhoto.addEventListener('click', () => { void operation(status, [photo, removePhoto, remove], async () => { await removeVersionImage(personaId, id); await refreshVersionAvatar(personaId); }); });
        remove.addEventListener('click', () => { void operation(status, [photo, removePhoto, remove], () => removeImageBranch(personaId, id)); });
        actions.append(removePhoto, remove); node.append(make('div', 'pao-help', 'Parent version'), parent, make('div', 'pao-help', 'AND this extra choice'), trigger, photo, actions, status);
        addForm(id, node); content.append(node); append(id, depth + 1, seen);
      }
    };
    append(rootId, 0);
    if (byId.has(rootId) || rootGroup) addForm(rootId, content);
    details.append(summary, content); (container.querySelector('.pao-card-controls') || container).append(details);
  };

  const renderGroupBulkControls = (container, personaId, controller) => {
    const row = make('div', 'pao-bulk-groups');
    for (const [label, collapse] of [['Expand all', false], ['Collapse all', true]]) {
      const button = make('button', 'pao-btn', label); button.type = 'button';
      button.setAttribute('aria-label', label + ' groups'); button.title = label + ' groups';
      button.addEventListener('click', event => {
        event.preventDefault(); event.stopPropagation();
        if (controller.editorSections) {
          const layout = layoutFor(personaId);
          controller.editorSections.groups = new Set(collapse ? [] : [...layout.groups.map(group => group.id), '__ungrouped__']);
          controller.editorSections.categories = new Set(collapse ? [] : [...layout.categories.map(category => category.id), '__uncategorized__']);
          if (controller.editorSections.library) controller.editorSections.library.expanded = new Set(collapse ? [] : [...layout.categories.map(category => category.id), '']);
        }
        mutateLayout(personaId, draft => {
          draft.collapsedGroupIds = collapse ? [...draft.groups.map(group => group.id), '__ungrouped__'] : [];
          if (controller.editorSections || !collapse) draft.collapsedCategoryIds = collapse ? [...draft.categories.map(category => category.id), '__uncategorized__'] : [];
        }, collapse ? 'All groups collapsed' : 'All groups expanded');
        controller.render();
      });
      row.append(button);
    }
    container.append(row);
  };
  const renderExistingAddonVersions = (container, body, personaId, ids, controller) => {
    const layout = layoutFor(personaId);
    for (const id of ids) {
      if (layout.variants[id]?.automatic) continue;
      const hasTree = Object.values(layout.variants).some(rule => rule.automatic && rule.parentId === id);
      if (!layout.variants[id] && !hasTree) continue;
      const section = make('details', 'pao-existing-version');
      section.dataset.paoOptionKey = personaId + ':existing-version:' + id;
      section.open = expandedEditorOptions.has(section.dataset.paoOptionKey);
      section.append(make('summary', '', 'Existing versions: ' + addonPath(personaId, id)));
      if (layout.variants[id]) renderVariantOptions(section, personaId, id, controller);
      if (hasTree) renderVersionTree(section, body, personaId, id, controller);
      container.append(section);
    }
  };
  const renderGroupOptions = (body, personaId, group, order, controller, wrappers) => {
    const host = ctx.dom.inject(body, '<details class="pao-group-options"><summary>Group options &amp; avatar</summary><div class="pao-group-options-body"></div></details>', "beforeend");
    host.dataset.paoLibraryOptions = group.id;
    host.style.order = String(order); wrappers.push(host);
    host.classList.toggle("pao-collapsed-item", controller.editorSections ? !controller.editorSections.groups.has(group.id) : layoutFor(personaId).collapsedGroupIds.includes(group.id));
    const details = host.querySelector("details") || host;
    details.dataset.paoOptionKey = personaId + ":group:" + group.id;
    details.open = expandedEditorOptions.has(details.dataset.paoOptionKey);
    const content = host.querySelector(".pao-group-options-body");
    const label = make("label", "pao-option-label", "Exclusive selection set"), input = make("input", "pao-input pao-selection-set");
    input.value = group.selectionSet || ""; input.maxLength = 80; input.placeholder = "e.g. Age";
    input.setAttribute("aria-label", "Exclusive selection set for " + group.name);
    label.append(input); content.append(label, make("div", "pao-help", "Give Adult, Teen and Child the same set name (Age). Choosing an add-on in one group then turns off the other ages in that set."));
    input.addEventListener("change", () => { mutateLayout(personaId, draft => { const target = draft.groups.find(item => item.id === group.id); if (target) { if (input.value.trim()) target.selectionSet = input.value.trim(); else delete target.selectionSet; } }, "Selection set saved"); });
    const key = textKey(personaId, group.id), stored = personas.find(item => item.id === personaId)?.metadata?.addons || [];
    const linked = stored.find(item => item.id === (group.textAddonId || group.baseAddonId)) || globals.find(item => item.id === group.baseAddonId);
    if (!groupTextDrafts.has(key)) groupTextDrafts.set(key, { personaId, groupId: group.id, body, value: group.text ?? linked?.content ?? '', saved: group.textAddonId ? linked?.content : typeof group.text === 'string' && group.text ? undefined : group.text ?? linked?.content ?? '', running: false, status: '' });
    const draft = groupTextDrafts.get(key); draft.body = body;
    const canonical = group.text ?? linked?.content ?? '';
    if (!draft.running && !draft.timer && draft.value === draft.saved && draft.value !== canonical) { draft.value = canonical; draft.saved = group.textAddonId ? linked?.content : canonical; }
    const textLabel = make('label', 'pao-option-label', 'Group add-on text'), textField = make('textarea', 'pao-group-text');
    textField.rows = 4; textField.value = draft.value; textField.placeholder = 'Text to add before any choice from this group…'; textField.setAttribute('aria-label', 'Group add-on text for ' + group.name); textField.dataset.paoTextKey = key;
    const textStatus = make('div', 'pao-group-text-status', draft.status || 'Saves automatically'); textStatus.dataset.paoTextStatus = key; textStatus.setAttribute('role', 'status');
    const saveText = make('button', 'pao-btn', 'Save group text'); saveText.type = 'button';
    const queueText = () => { draft.value = textField.value; reportGroupText(key, 'Unsaved changes…'); clearTimeout(draft.timer); draft.timer = setTimeout(() => flushGroupText(key), 500); };
    textField.addEventListener('input', queueText); textField.addEventListener('blur', () => flushGroupText(key)); saveText.addEventListener('click', () => { draft.value = textField.value; if (!layoutFor(personaId).groups.find(item => item.id === group.id)?.textAddonId && draft.value.trim()) draft.saved = undefined; flushGroupText(key); });
    textLabel.append(textField); content.append(textLabel, make('div', 'pao-help', 'Main persona description → this group text → your selected add-on → other add-ons. Applies while a main choice in this group is on. Leave blank to add no group text.'), textStatus, saveText);
    if (typeof group.text === 'string' && draft.value !== draft.saved && !draft.running && !draft.timer) draft.timer = setTimeout(() => flushGroupText(key), 500);
    const row = make("div", "pao-avatar-tools"), upload = make("button", "pao-btn", "Upload group avatar"), file = make("input"), source = make("select", "pao-select"), use = make("button", "pao-btn", "Use avatar"), clear = make("button", "pao-btn", "Clear group avatar"), status = make("div", "pao-status", group.avatar ? "Group avatar assigned" : "No group avatar assigned");
    file.type = "file"; file.accept = "image/*"; file.hidden = true;
    file.setAttribute("aria-label", "Upload avatar for " + group.name);
    source.setAttribute("aria-label", "Existing avatar for " + group.name);
    const empty = make("option", "", "Or use an add-on's avatar…"); empty.value = ""; source.append(empty);
    for (const addon of addonsFor(personaId).filter(item => item.avatar_image_id)) { const option = make("option", "", addon.label); option.value = addon.id; source.append(option); }
    for (const button of [upload, use, clear]) button.type = "button";
    upload.disabled = use.disabled = !group.addonIds.length; clear.disabled = !group.avatar;
    upload.addEventListener("click", () => file.click());
    const run = async operation => {
      for (const control of [upload, use, clear, source]) control.disabled = true;
      status.textContent = "Applying group avatar…";
      try { await operation(); controller.render(); }
      catch (error) { status.textContent = error.message; upload.disabled = use.disabled = !group.addonIds.length; source.disabled = false; clear.disabled = !group.avatar; }
    };
    file.addEventListener("change", () => { const selected = file.files?.[0]; file.value = ""; if (selected) void run(() => bindGroupAvatar(personaId, group.id, null, selected)); });
    use.addEventListener("click", () => {
      const addon = addonsFor(personaId).find(item => item.id === source.value);
      if (!addon?.avatar_image_id) { status.textContent = "Choose an add-on with an assigned avatar first."; return; }
      void run(() => bindGroupAvatar(personaId, group.id, { image_id: addon.avatar_image_id, avatar_crop_image_id: addon.avatar_crop_image_id || null }));
    });
    clear.addEventListener("click", () => { void run(() => clearGroupAvatar(personaId, group.id)); });
    row.append(upload, source, use, clear, file); content.append(row, status, make("div", "pao-help", "Apply a base image to the main add-ons in this group. Image sub-versions keep their own pictures. Individual add-ons can still have their own avatars."));
    renderVersionTree(content, body, personaId, 'group:' + group.id, controller);
    renderExistingAddonVersions(content, body, personaId, group.addonIds, controller);
  };
  const renderVariantOptions = (host, personaId, addonId, controller) => {
    const layout = layoutFor(personaId), rule = layout.variants[addonId];
    const details = make("details", "pao-variant-config"), summary = make("summary", "", rule ? "Conditional version: " + rule.family : "Conditional version (optional)");
    const fields = make("div", "pao-variant-fields"), family = make("input", "pao-input"), condition = make("select", "pao-select"), status = make("div", "pao-status");
    details.dataset.paoOptionKey = personaId + ":addon:" + addonId;
    details.open = expandedEditorOptions.has(details.dataset.paoOptionKey);
    family.value = rule?.family || ""; family.maxLength = 100; family.placeholder = "Shared choice name, e.g. Cat demihuman"; family.setAttribute("aria-label", "Shared choice name");
    condition.setAttribute("aria-label", "Available when");
    const empty = make("option", "", "Available when…"); empty.value = ""; condition.append(empty);
    for (const group of layout.groups.filter(item => !item.addonIds.includes(addonId))) { const option = make("option", "", "Group: " + group.name); option.value = "group:" + group.id; condition.append(option); }
    for (const addon of addonsFor(personaId).filter(item => item.id !== addonId && (!layout.variants[item.id] || familyKey(layout.variants[item.id].family) !== familyKey(rule?.family)))) { const option = make("option", "", "Add-on: " + addon.label); option.value = "addon:" + addon.id; condition.append(option); }
    if (rule?.when && ![...condition.querySelectorAll("option")].some(option => option.value === rule.when)) { const missing = make("option", "", "Missing context — choose another"); missing.value = rule.when; condition.append(missing); }
    condition.value = rule?.when || "";
    const save = () => {
      const name = family.value.trim(), when = condition.value;
      const duplicate = Object.entries(layoutFor(personaId).variants).some(([id, item]) => id !== addonId && familyKey(item.family) === familyKey(name) && item.when === when);
      if (name && when && duplicate) { status.textContent = "That choice already has a version for this context."; return; }
      const proposed = structuredClone(layoutFor(personaId));
      if (name) proposed.variants[addonId] = { family: name, when }; else delete proposed.variants[addonId];
      if (name && familyResolutionOrder(proposed, variantFamilies(proposed)).blocked.includes(familyKey(name))) { status.textContent = "That would create a circular dependency. Choose another parent."; return; }
      mutateLayout(personaId, draft => { if (name) draft.variants[addonId] = { family: name, when }; else delete draft.variants[addonId]; }, name && !when ? "Choose a context to finish this conditional version" : "Conditional version saved");
      summary.textContent = name ? "Conditional version: " + name : "Conditional version (optional)";
      status.textContent = name && !when ? "Choose the age/context for this version." : "Saved";
    };
    family.addEventListener("change", save); condition.addEventListener("change", save);
    fields.append(family, condition, make("div", "pao-help", "Use the same choice name for child, teen and adult versions. Choose the age group or exact parent version this choice requires. Use Image sub-versions below for Victorian → Bunny → Maid and deeper image-only branches."), status);
    details.append(summary, fields); (host.querySelector(".pao-card-controls") || host).append(details);
  };
  const findPersonaForEditor = (body, localInputs) => {
    const labels = localInputs.map((input) => input.value.trim()), dialogText = body.closest('[role="dialog"]')?.textContent || "";
    const candidates = personas.map((persona) => {
      const local = Array.isArray(persona.metadata?.addons) ? persona.metadata.addons : [];
      let score = local.length === labels.length ? 20 : -Math.abs(local.length - labels.length) * 5;
      labels.forEach((label, index) => {
        if ((local[index]?.label || "").trim() === label)
          score += 3;
      });
      if (persona.name && dialogText.includes(persona.name))
        score += 10;
      return { persona, score };
    }).sort((a, b) => b.score - a.score);
    return candidates[0] && candidates[0].score > 0 ? candidates[0].persona : null;
  };
  // Keep React-owned cards in their original parent. Only extension-owned
  // controls are composed into the inspector; native edits/uploads retain
  // their own event handlers, drafts, and DOM identity.
  const renderLibraryEditor = (body, persona, layout, pairs, sections, top, controller, wrappers) => {
    const state = controller.editorSections.library ||= { section: '', addon: '', tab: 'text', mode: 'edit', query: '', expanded: new Set(), browsing: true };
    const sectionKey = section => section.id || (section.direct ? 'category:' + section.categoryId : UNGROUPED_KEY);
    let selected = sections.find(section => sectionKey(section) === state.section);
    if (state.addon && !pairs.some(pair => pair.addon.id === state.addon)) state.addon = '';
    if (!selected) { state.section = ''; state.addon = ''; }
    body.classList.add('pao-library-root');
    body.classList.toggle('pao-library-browsing', state.browsing);
    const inject = (className) => { const host = ctx.dom.inject(body, '<div></div>', 'beforeend'); host.classList.add(className); wrappers.push(host); return host; };
    const button = (label, action, className = 'pao-btn') => { const node = make('button', className, label); node.type = 'button'; node.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); action(); }); return node; };
    const choose = section => { state.section = sectionKey(section); state.addon = ''; state.mode = 'edit'; state.tab = 'text'; state.browsing = false; controller.render(); };
    const visiblePairs = pairs.filter(pair => !groupTextIds(layout).has(pair.addon.id) && !layout.variants[pair.addon.id]?.automatic);
    const addNative = () => { const trigger = body.querySelector('button[class*="_sectionAddBtn_"]'); if (trigger) { state.awaitingAddon = true; state.mode = 'edit'; state.browsing = false; trigger.click(); } };
    if (state.awaitingAddon) {
      const fresh = visiblePairs.find(pair => !state.knownIds?.includes(pair.addon.id));
      if (fresh) { state.addon = fresh.addon.id; selected = sections.find(section => section.ids.includes(state.addon)); state.section = selected ? sectionKey(selected) : UNGROUPED_KEY; state.awaitingAddon = false; }
    }
    state.knownIds = visiblePairs.map(pair => pair.addon.id);
    const bar = inject('pao-library-bar');
    const search = make('input', 'pao-input pao-library-search'); search.type = 'search'; search.placeholder = 'Find an add-on…'; search.setAttribute('aria-label', 'Find an add-on'); search.value = state.query;
    bar.append(search, button(state.mode === 'organize' ? 'Done' : 'Organize', () => { state.mode = state.mode === 'organize' ? 'edit' : 'organize'; state.browsing = false; controller.render(); }), button('+', addNative, 'pao-btn pao-library-new'));
    bar.lastElementChild.setAttribute('aria-label', 'New add-on');
    const nav = inject('pao-library-nav'); nav.setAttribute('aria-label', 'Add-on library');
    const renderNav = () => {
      nav.replaceChildren();
      const q = state.query.trim().toLocaleLowerCase();
      const entry = (label, action, active, child = false, meta = '') => { const row = button('', action, 'pao-btn' + (child ? ' pao-library-child' : '')); const name = make('span', 'pao-library-nav-label', label); row.append(name); if (meta) row.append(make('span', 'pao-help', meta)); row.setAttribute('aria-current', String(active)); nav.append(row); return row; };
      if (q) {
        for (const section of sections.filter(item => item.name.toLocaleLowerCase().includes(q))) entry(section.name, () => choose(section), state.section === sectionKey(section));
        for (const {addon} of visiblePairs.filter(pair => pair.addon.label.toLocaleLowerCase().includes(q))) entry(addon.label, () => { const section = sections.find(item => item.ids.includes(addon.id)); if (section) state.section = sectionKey(section); state.addon = addon.id; state.mode = 'edit'; state.browsing = false; controller.render(); }, state.addon === addon.id, true);
        if (!nav.children.length) nav.append(make('div', 'pao-empty', 'No matching add-ons or groups.'));
      } else {
        const cats = [...layout.categories, {id:'',name:'Uncategorized'}];
        for (const cat of cats) {
          const members = sections.filter(section => (section.categoryId || '') === cat.id && (section.id || section.ids.length));
          if (!members.length && !cat.id) continue;
          const open = state.expanded.has(cat.id);
          const toggle = entry((open ? '▾ ' : '▸ ') + cat.name, () => { if (open) state.expanded.delete(cat.id); else state.expanded.add(cat.id); renderNav(); }, false, false, String(members.reduce((n,s)=>n+s.ids.filter(id=>visiblePairs.some(p=>p.addon.id===id)).length,0)));
          toggle.setAttribute('aria-expanded', String(open));
          if (open) for (const section of members) entry(section.direct ? 'No group' : section.name, () => choose(section), state.section === sectionKey(section) && !state.addon, true);
        }
      }
      entry('+ New group / category', () => { state.mode = 'organize'; state.browsing = false; controller.render(); }, false);
      entry('Tag bindings', () => { state.mode = 'rules'; state.browsing = false; controller.render(); }, state.mode === 'rules');
      const globalLibrary = body.querySelector('button[class*="_manageLibraryBtn_"]');
      if (globalLibrary) entry('Global library', () => globalLibrary.click(), false);
    };
    renderNav();
    search.addEventListener('input', () => { state.query = search.value; state.browsing = true; body.classList.add('pao-library-browsing'); renderNav(); });
    // Structure management is the existing editor, available on demand rather
    // than above every add-on. Do not alter saved category/group data on open.
    top.classList.add('pao-library-management');
    top.classList.toggle('pao-library-hidden', !['organize','rules'].includes(state.mode));
    const tool = top.querySelector('.pao-editor-tools') || top;
    for (const node of [...tool.children]) {
      const rule = node.classList.contains('pao-bind-section');
      node.classList.toggle('pao-library-hidden', state.mode === 'rules' ? !rule : rule);
    }
    for (const section of sections) {
      const heading = body.querySelector('[data-pao-library-heading="' + CSSescape(sectionKey(section)) + '"]');
      heading?.classList.add('pao-library-hidden');
    }
    const inspector = inject('pao-library-inspector');
    inspector.classList.toggle('pao-library-hidden', state.mode !== 'edit');
    const title = make('div', 'pao-library-title');
    const back = button('‹', () => { state.browsing = true; state.addon = ''; controller.render(); }, 'pao-btn pao-library-back'); back.setAttribute('aria-label', 'Back to add-on library');
    const active = visiblePairs.find(pair => pair.addon.id === state.addon);
    title.append(back, make('strong', '', active?.addon.label || selected?.name || 'Add-on library'));
    if (selected?.id && !active) { const options = button('⋯', () => { state.tab = 'rules'; controller.render(); }); options.setAttribute('aria-label', 'Group options'); title.append(options); }
    inspector.append(title);
    if (selected) inspector.append(make('div', 'pao-library-path', (layout.categories.find(cat => cat.id === selected.categoryId)?.name || 'Uncategorized') + ' / ' + (selected.direct ? 'No group' : selected.name)));
    if (active) {
      inspector.classList.add('pao-library-addon-open');
      inspector.append(button('‹ ' + (selected?.name || 'Add-ons'), () => { state.addon = ''; controller.render(); }));
    } else if (selected) {
      const tabs = make('div', 'pao-library-tabs');
      for (const [id,label] of [['text','Text & choices'],['images','Images'],['rules','Rules']]) { const tab = button(label, () => { state.tab = id; controller.render(); }); tab.setAttribute('aria-pressed', String(state.tab === id)); tabs.append(tab); }
      inspector.append(tabs);
      const options = [...body.querySelectorAll('[data-pao-library-options]')].find(node => node.dataset.paoLibraryOptions === selected.id);
      if (options) {
        options.classList.remove('pao-collapsed-item'); inspector.append(options);
        const details = options.querySelector('.pao-group-options') || options; details.open = true;
        const content = options.querySelector('.pao-group-options-body');
        let part = 'rules';
        for (const node of [...content.children]) {
          if (node.querySelector('.pao-group-text')) part = 'text';
          if (node.classList.contains('pao-avatar-tools')) part = 'images';
          node.classList.toggle('pao-library-hidden', part !== state.tab);
        }
        if (state.tab === 'images') { const tree = content.querySelector('.pao-version-tree'); if (tree) tree.open = true; }
      }
      if (state.tab === 'rules') {
        const heading = [...body.querySelectorAll('[data-pao-library-heading]')].find(node => node.dataset.paoLibraryHeading === sectionKey(selected));
        if (heading) { heading.classList.remove('pao-library-hidden'); inspector.append(heading); }
      }
      if (state.tab === 'text') {
        const heading = make('div','pao-library-title'); heading.append(make('strong','','Add-ons'),button('+',addNative)); inspector.append(heading);
        for (const id of selected.ids) { const pair = visiblePairs.find(item => item.addon.id === id); if (!pair) continue; const row = button('', () => { state.addon = id; controller.render(); }, 'pao-library-choice'); row.append(make('span','',pair.card.querySelector('input[class*="_addonLabelInput_"]')?.value || pair.addon.label),make('span','','›')); inspector.append(row); }
        if (!selected.ids.length) inspector.append(make('div','pao-empty','No add-ons in this group yet. Use + to create one.'));
      }
      if (!selected.id && state.tab !== 'text') inspector.append(make('div','pao-empty',state.tab === 'images' ? 'Choose an add-on to edit its avatar. Group image versions are available inside a group.' : 'Choose an add-on to edit its category and trigger tags.'));
    } else inspector.append(make('div','pao-library-empty','Choose a category and group from the library, or find an add-on by name.'));
    for (const pair of pairs) {
      pair.card.classList.toggle('pao-library-hidden', state.mode !== 'edit' || pair.addon.id !== state.addon);
      if (pair.addon.id === state.addon) { pair.card.classList.remove('pao-collapsed-item'); pair.card.dataset.paoLibraryCard = 'true'; }
      else delete pair.card.dataset.paoLibraryCard;
    }
    for (const host of body.querySelectorAll(':scope > [data-pao-library-options]')) host.classList.add('pao-library-hidden');
    for (const node of body.querySelectorAll(':scope > [class*="_sectionAddRow_"],:scope > button[class*="_sectionAddBtn_"]')) {
      const attach = !!node.querySelector('[class*="_attachWrapper_"]');
      node.classList.toggle('pao-library-native-add', !attach);
      if (attach) { node.style.gridColumn = '1 / -1'; node.style.gridRow = 'auto'; }
    }
    if (state.mode !== 'edit') { const backTools = button('‹ Library', () => { state.mode='edit'; state.browsing=true; controller.render(); }); tool.prepend(backTools); }
  };
  const CSSescape = value => String(value).replace(/["\\]/g, '\\$&');
  const mountEditor = (body) => {
    const previousTextFocus = captureTextFocus(body);
    const localInputs = [...body.querySelectorAll('input[class*="_addonLabelInput_"]')];
    const localCards = localInputs.map((input) => input.closest('[class*="_addonCard_"]')).filter((card) => !!card);
    const globalCards = [...body.querySelectorAll('[class*="_addonCardGlobal_"]')];
    const persona = findPersonaForEditor(body, localInputs);
    if (!persona)
      return;
    if (editorSectionStates.get(body)?.personaId !== persona.id) editorSectionStates.set(body, { personaId: persona.id, groups: new Set(), categories: new Set() });
    const editorSections = editorSectionStates.get(body);
    const views = personaAddons(persona, globals), localViews = views.filter((addon) => !addon.global), globalViews = views.filter((addon) => addon.global);
    const pairs = [...localCards.map((card, index) => ({ card, addon: localViews[index] })), ...globalCards.map((card, index) => ({ card, addon: globalViews[index] }))].filter((pair) => !!pair.addon);
    const textIds = groupTextIds(layoutFor(persona.id));
    const library = editorSections.library;
    if (library?.awaitingAddon) {
      const fresh = pairs.find(pair => !library.knownIds?.includes(pair.addon.id) && !textIds.has(pair.addon.id) && !layoutFor(persona.id).variants[pair.addon.id]?.automatic);
      if (fresh) {
        const target = library.section;
        library.awaitingAddon = false; library.addon = fresh.addon.id;
        if (target && target !== UNGROUPED_KEY) mutateLayout(persona.id, draft => {
          const id = fresh.addon.id, group = draft.groups.find(item => item.id === target);
          draft.groups.forEach(item => { item.addonIds = item.addonIds.filter(member => member !== id); });
          draft.ungroupedOrder = draft.ungroupedOrder.filter(member => member !== id);
          if (group) { group.addonIds.push(id); delete draft.addonCategories[id]; }
          else { draft.ungroupedOrder.push(id); if (target.startsWith('category:')) draft.addonCategories[id] = target.slice(9); }
        }, 'Add-on placed in the selected group');
      }
    }
    for (const pair of pairs) if (textIds.has(pair.addon.id)) { pair.card.classList.add('pao-group-text-native-hidden'); pair.card.dataset.paoAddonId = pair.addon.id; pair.card.dataset.paoPersonaId = persona.id; }
    const signature = `${persona.id}|${pairs.map((pair) => `${pair.addon.id}:${pair.addon.label}`).join("|")}`;
    const existing = editorControllers.get(body);
    if (existing) {
      if (existing.signature !== signature) {
        existing.destroy();
        editorControllers.delete(body);
      } else
        return;
    }
    const wrappers = [];
    let rendering = false;
    const controller = { signature, wrappers, editorSections, render() {
      const textFocus = captureTextFocus(body);
      if (rendering || !body.isConnected)
        return;
      rendering = true;
      for (const wrapper of wrappers) for (const details of wrapper.querySelectorAll("details[data-pao-option-key]")) {
        if (details.open) expandedEditorOptions.add(details.dataset.paoOptionKey); else expandedEditorOptions.delete(details.dataset.paoOptionKey);
      }
      for (const wrapper of wrappers.splice(0)) {
        try {
          ctx.dom.uninject(wrapper);
        } catch {
          wrapper.remove();
        }
      }
      const layout = layoutFor(persona.id), byId = new Map(pairs.map((pair) => [pair.addon.id, pair]));
      for (const { card, addon } of pairs) { card.dataset.paoAddonId = addon.id; card.dataset.paoPersonaId = persona.id; }
    for (const { card } of pairs)
        card.classList.remove("pao-collapsed-item");
      const top = ctx.dom.inject(body, '<section class="pao-editor-tools"><div class="pao-editor-title">Add-on groups</div><div class="pao-help">Create and order groups here.</div><div class="pao-add-group"><input class="pao-input" placeholder="New group name"><button class="pao-btn pao-btn-primary" type="button">Add group</button></div><div class="pao-bind-section"><div class="pao-bind-title">Add-on tag auto-bind rules</div><div class="pao-help">Each binding is independent. Add as many character tag → add-on pairs as you need.</div><div class="pao-bind-add"><input class="pao-input pao-bind-tag" list="pao-character-tags" placeholder="Character tag"><select class="pao-select pao-bind-addon" aria-label="Add-on"></select><button class="pao-btn pao-bind-button" type="button">Add binding</button></div><div class="pao-bind-rules"></div></div><div class="pao-status">Ready</div></section>', "afterbegin");
      top.style.order = "-2000";
      wrappers.push(top);
      renderGroupBulkControls(top.querySelector(".pao-editor-tools") || top, persona.id, controller);
      const manager = make("div", "pao-category-manager");
      manager.append(make("div", "pao-editor-title", "Categories"), make("div", "pao-help", "Put groups or individual add-ons inside categories. The chat picker shows category filters and collapsible headings."));
      const createRow = make("div", "pao-category-create"), categoryInput = make("input", "pao-input"), addCategory = make("button", "pao-btn pao-btn-primary", "Add category");
      categoryInput.placeholder = "New category name";
      categoryInput.setAttribute("aria-label", "New category name");
      addCategory.type = "button";
      const createCategory = event => {
        event.preventDefault(); event.stopPropagation();
        const name = categoryInput.value.trim();
        if (!name) { categoryInput.focus(); return; }
        mutateLayout(persona.id, draft => draft.categories.push({ id: makeId("category"), name }), "Category added");
        controller.render();
      };
      addCategory.addEventListener("click", createCategory);
      categoryInput.addEventListener("keydown", event => { if (event.key === "Enter") createCategory(event); });
      createRow.append(categoryInput, addCategory); manager.append(createRow);
      layout.categories.forEach((category, index) => {
        const row = make("div", "pao-category-row"), name = make("input", "pao-input"), up = make("button", "pao-btn pao-icon", "↑"), down = make("button", "pao-btn pao-icon", "↓"), remove = make("button", "pao-btn pao-btn-danger", "Delete");
        name.value = category.name; name.setAttribute("aria-label", "Category name");
        for (const button of [up, down, remove]) button.type = "button";
        up.setAttribute("aria-label", "Move category up"); down.setAttribute("aria-label", "Move category down");
        up.disabled = index === 0; down.disabled = index === layout.categories.length - 1;
        name.addEventListener("change", () => {
          mutateLayout(persona.id, draft => { const current = draft.categories.find(item => item.id === category.id); if (current) current.name = name.value.trim() || "Untitled category"; }, "Category renamed"); controller.render();
        });
        const reorder = direction => {
          mutateLayout(persona.id, draft => { const ids = moveItem(draft.categories.map(item => item.id), category.id, direction); draft.categories.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); }, "Category order saved"); controller.render();
        };
        up.addEventListener("click", () => reorder(-1)); down.addEventListener("click", () => reorder(1));
        remove.addEventListener("click", () => {
          ctx.ui.showConfirm({ title: "Delete category?", message: "Its groups and add-ons will be kept under Uncategorized.", variant: "danger", confirmLabel: "Delete category", cancelLabel: "Cancel" }).then(({ confirmed }) => {
            if (!confirmed) return;
            mutateLayout(persona.id, draft => { draft.categories = draft.categories.filter(item => item.id !== category.id); draft.groups.forEach(group => { if (group.categoryId === category.id) group.categoryId = ""; }); }, "Category deleted"); controller.render();
          });
        });
        row.append(name, up, down, remove); manager.append(row);
      });
      const editorTools = top.querySelector(".pao-editor-tools") || top;
      editorTools.insertBefore(manager, top.querySelector(".pao-add-group"));
      const newGroupCategory = make("select", "pao-select pao-group-category");
      newGroupCategory.setAttribute("aria-label", "New group category");
      for (const category of [{ id: "", name: "Uncategorized" }, ...layout.categories]) { const option = make("option", "", category.name); option.value = category.id; newGroupCategory.append(option); }
      top.querySelector(".pao-add-group").append(newGroupCategory);
      const knownVersionIds = new Set([...addonsFor(persona.id).map(addon => addon.id), ...layout.groups.map(group => 'group:' + group.id)]);
      const missingParents = new Set(Object.values(layout.variants).filter(rule => rule.automatic && !knownVersionIds.has(rule.parentId)).map(rule => rule.parentId));
      for (const missing of missingParents) renderVersionTree(top.querySelector(".pao-editor-tools") || top, body, persona.id, missing, controller, true);
      renderExistingAddonVersions(top.querySelector(".pao-editor-tools") || top, body, persona.id, layout.ungroupedOrder, controller);
      const groupInput = top.querySelector(".pao-add-group .pao-input"), groupButton = top.querySelector(".pao-add-group .pao-btn-primary"), status = top.querySelector(".pao-status");
      const createGroup = (event) => {
        event?.preventDefault();
        event?.stopPropagation();
        const name = groupInput.value.trim();
        if (!name) {
          status.textContent = "Enter a group name first.";
          groupInput.focus();
          return;
        }
        try {
          mutateLayout(persona.id, (draft) => draft.groups.push({ id: makeId("group"), name, addonIds: [], categoryId: newGroupCategory.value }), "Group added");
          controller.render();
        } catch (error) {
          status.textContent = error instanceof Error ? `Could not add group: ${error.message}` : "Could not add group.";
        }
      };
      groupButton.addEventListener("click", createGroup);
      groupInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter")
          createGroup(event);
      });
      const bindTag = top.querySelector(".pao-bind-tag"), bindAddon = top.querySelector(".pao-bind-addon"), bindButton = top.querySelector(".pao-bind-button"), bindRules = top.querySelector(".pao-bind-rules");
      for (const addon of views.filter(item => !groupTextIds(layout).has(item.id))) {
        const option = make("option", "", addon.label);
        option.value = addon.id;
        bindAddon.append(option);
      }
      bindButton.disabled = views.length === 0;
      const addBinding = (event) => {
        event?.preventDefault();
        event?.stopPropagation();
        const tag = bindTag.value.trim(), addonId = bindAddon.value;
        if (!tag) {
          status.textContent = "Choose or enter a character tag first.";
          bindTag.focus();
          return;
        }
        if (!addonId) {
          status.textContent = "Choose an add-on first.";
          return;
        }
        const duplicate = (layout.tagRules[addonId] ?? []).some((item) => item.toLocaleLowerCase() === tag.toLocaleLowerCase());
        if (duplicate) {
          status.textContent = "That binding already exists.";
          return;
        }
        mutateLayout(persona.id, (draft) => {
          draft.tagRules[addonId] = [...draft.tagRules[addonId] ?? [], tag];
        }, "Auto-bind added");
        controller.render();
      };
      bindButton.addEventListener("click", addBinding);
      bindTag.addEventListener("keydown", (event) => {
        if (event.key === "Enter")
          addBinding(event);
      });
      const addonById = new Map(views.map((addon) => [addon.id, addon]));
      for (const [addonId, tags] of Object.entries(layout.tagRules)) {
        for (const tag of tags) {
          const row = make("div", "pao-bind-rule"), tagName = make("span", "pao-bind-value", tag), arrow = make("span", "pao-bind-arrow", "→"), addonName = make("span", "pao-bind-value", addonById.get(addonId)?.label || "Missing add-on"), removeBinding = make("button", "pao-btn pao-btn-danger", "Remove");
          removeBinding.type = "button";
          removeBinding.addEventListener("click", () => {
            mutateLayout(persona.id, (draft) => {
              draft.tagRules[addonId] = (draft.tagRules[addonId] ?? []).filter((item) => item !== tag);
              if (!draft.tagRules[addonId]?.length)
                delete draft.tagRules[addonId];
            }, "Auto-bind removed");
            controller.render();
          });
          row.append(tagName, arrow, addonName, removeBinding);
          bindRules.append(row);
        }
      }
      document.addEventListener("pao:settings-saved", (event) => {
        const target = top.querySelector(".pao-status");
        if (target)
          target.textContent = event.detail;
      }, { once: true });
      for (const child of [...body.children]) {
        if (child === top || child.dataset.spindleExt)
          continue;
        if (child.matches('[class*="_sectionHeader_"],[class*="_sectionHint_"],[class*="_sectionDivider_"],[class*="_emptySection_"]'))
          child.classList.add("pao-native-section-hidden");
        if (child.matches('[class*="_sectionAddRow_"]'))
          child.style.order = "9000";
      }
      const editorLabels = new Map(pairs.map(({card, addon}) => [addon.id, card.querySelector('input[class*="_addonLabelInput_"]')?.value || addon.label]));
      const sections = [...layout.groups.map((group) => ({ id: group.id, collapseKey: group.id, name: group.name, ids: group.addonIds, categoryId: group.categoryId })), ...layout.categories.map(category => ({ id: '', direct: true, categoryId: category.id, name: category.name, ids: layout.ungroupedOrder.filter(id => layout.addonCategories[id] === category.id) })).filter(section => section.ids.length), { id: "", collapseKey: UNGROUPED_KEY, name: "Ungrouped", ids: layout.ungroupedOrder.filter(id => !layout.addonCategories[id]) }].map(section => ({ ...section, ids: alphabeticalAddonIds(section.ids, editorLabels) }));
      sections.forEach((section, sectionIndex) => {
        const collapsed = section.direct ? !editorSections.categories.has(section.categoryId) : !editorSections.groups.has(section.collapseKey);
        if (section.direct) {
          const heading = ctx.dom.inject(body, '<button class="pao-direct-category-heading" type="button"><span class="pao-direct-category-arrow" aria-hidden="true"></span><span class="pao-direct-category-name"></span></button>', 'beforeend');
          heading.dataset.paoLibraryHeading = 'category:' + section.categoryId;
          const toggle = heading.querySelector('.pao-direct-category-heading') || heading;
          toggle.querySelector('.pao-direct-category-arrow').textContent = collapsed ? '\u25b8' : '\u25be';
          toggle.querySelector('.pao-direct-category-name').textContent = section.name;
          toggle.setAttribute('aria-expanded', String(!collapsed));
          toggle.setAttribute('aria-label', 'Toggle category ' + section.name);
          toggle.addEventListener('click', event => {
            event.preventDefault(); event.stopPropagation();
            if (collapsed) editorSections.categories.add(section.categoryId); else editorSections.categories.delete(section.categoryId);
            mutateLayout(persona.id, draft => {
              draft.collapsedCategoryIds = collapsed ? draft.collapsedCategoryIds.filter(id => id !== section.categoryId) : [...draft.collapsedCategoryIds, section.categoryId];
            }, collapsed ? 'Category opened' : 'Category closed');
            controller.render();
          });
          heading.style.order = String(-1500 + sectionIndex * 100); wrappers.push(heading);
        } else {
        const heading = ctx.dom.inject(body, '<div class="pao-group-heading"><button class="pao-btn pao-icon pao-collapse" type="button" aria-label="Toggle group"></button><input class="pao-input" aria-label="Group name"><span class="pao-group-heading-actions"><button class="pao-btn pao-icon pao-up" type="button">↑</button><button class="pao-btn pao-icon pao-down" type="button">↓</button><button class="pao-btn pao-btn-danger pao-delete" type="button">Delete</button></span></div>', "beforeend");
        heading.dataset.paoLibraryHeading = section.id || UNGROUPED_KEY;
        heading.style.order = String(-1500 + sectionIndex * 100);
        wrappers.push(heading);
        const collapse = heading.querySelector(".pao-collapse"), nameInput = heading.querySelector(".pao-input"), up = heading.querySelector(".pao-up"), down = heading.querySelector(".pao-down"), remove = heading.querySelector(".pao-delete");
        collapse.textContent = collapsed ? "▸" : "▾";
        collapse.title = collapsed ? `Open ${section.name}` : `Close ${section.name}`;
        collapse.setAttribute("aria-expanded", String(!collapsed));
        collapse.addEventListener("click", () => {
          if (collapsed) editorSections.groups.add(section.collapseKey); else editorSections.groups.delete(section.collapseKey);
          mutateLayout(persona.id, (draft) => {
            draft.collapsedGroupIds = collapsed ? draft.collapsedGroupIds.filter((id) => id !== section.collapseKey) : [...draft.collapsedGroupIds, section.collapseKey];
          }, collapsed ? "Group opened" : "Group closed");
          controller.render();
        });
        if (section.id && layout.categories.length) {
          const selectCategory = make("select", "pao-select pao-group-category");
          selectCategory.setAttribute("aria-label", "Category for " + section.name);
          for (const category of [{ id: "", name: "Uncategorized" }, ...layout.categories]) { const option = make("option", "", category.name); option.value = category.id; selectCategory.append(option); }
          selectCategory.value = section.categoryId || "";
          selectCategory.addEventListener("change", () => { mutateLayout(persona.id, draft => { const group = draft.groups.find(item => item.id === section.id); if (group) group.categoryId = selectCategory.value; }, "Group category saved"); controller.render(); });
          const groupHeading = heading.querySelector(".pao-group-heading") || heading;
          groupHeading.insertBefore(selectCategory, heading.querySelector(".pao-group-heading-actions"));
        }
        nameInput.value = section.name;
        nameInput.disabled = !section.id;
        up.disabled = !section.id || sectionIndex === 0;
        down.disabled = !section.id || sectionIndex === layout.groups.length - 1;
        remove.hidden = !section.id;
        nameInput.addEventListener("change", () => {
          if (!section.id)
            return;
          mutateLayout(persona.id, (draft) => {
            const group = draft.groups.find((item) => item.id === section.id);
            if (group)
              group.name = nameInput.value.trim() || "Untitled group";
          }, "Group renamed");
          controller.render();
        });
        up.addEventListener("click", () => {
          mutateLayout(persona.id, (draft) => {
            const index = draft.groups.findIndex((group) => group.id === section.id), [group] = draft.groups.splice(index, 1);
            if (group)
              draft.groups.splice(index - 1, 0, group);
          }, "Group order saved");
          controller.render();
        });
        down.addEventListener("click", () => {
          mutateLayout(persona.id, (draft) => {
            const index = draft.groups.findIndex((group) => group.id === section.id), [group] = draft.groups.splice(index, 1);
            if (group)
              draft.groups.splice(index + 1, 0, group);
          }, "Group order saved");
          controller.render();
        });
        remove.addEventListener("click", () => {
          ctx.ui.showConfirm({ title: `Delete ${section.name}?`, message: "Its add-ons will keep their category and trigger tags.", variant: "danger", confirmLabel: "Delete group", cancelLabel: "Cancel" }).then(({ confirmed }) => {
            if (!confirmed)
              return;
            mutateLayout(persona.id, (draft) => {
              const group = draft.groups.find((item) => item.id === section.id);
              draft.ungroupedOrder.push(...group?.addonIds ?? []);
              if (group?.categoryId) for (const member of group.addonIds) draft.addonCategories[member] = group.categoryId;
              draft.groups = draft.groups.filter((item) => item.id !== section.id);
            }, "Group deleted");
            controller.render();
          });
        });
        if (section.id) renderGroupOptions(body, persona.id, layout.groups.find(group => group.id === section.id), -1499 + sectionIndex * 100, controller, wrappers);
        }
        section.ids.forEach((id, addonIndex) => {
          const pair = byId.get(id);
          if (!pair)
            return;
          if (layout.variants[id]?.automatic) { pair.card.classList.add("pao-version-native-hidden"); return; }
          pair.card.classList.remove("pao-version-native-hidden");
          pair.card.style.order = String(-1490 + sectionIndex * 100 + addonIndex);
          pair.card.classList.toggle("pao-collapsed-item", collapsed);
          const controls = ctx.dom.inject(pair.card, '<div class="pao-card-controls"><div class="pao-card-row"><select class="pao-select pao-group-select" aria-label="Add-on group"></select><span class="pao-order"><button class="pao-btn pao-icon pao-up" type="button">↑</button><button class="pao-btn pao-icon pao-down" type="button">↓</button></span></div><div class="pao-rule-label">Activate for any of these character tags:</div><div class="pao-chips"></div><div class="pao-tag-add"><input class="pao-input" list="pao-character-tags" placeholder="Add another trigger tag"><button class="pao-btn" type="button">Add</button></div></div>', "beforeend");
          wrappers.push(controls);
          const select = controls.querySelector(".pao-group-select"), none = make("option", "", "No group");
          none.value = "";
          select.append(none);
          for (const group of layout.groups) {
            const option = make("option", "", group.name);
            option.value = group.id;
            select.append(option);
          }
          select.value = section.id;
          if (layout.categories.length) {
            const categorySelect = make('select', 'pao-select pao-addon-category'); categorySelect.setAttribute('aria-label', 'Add-on category');
            categorySelect.title = 'Choose a category to place this add-on directly in it, without a group.';
            for (const category of [{ id:'', name:'Uncategorized' }, ...layout.categories]) { const option = make('option','',category.name); option.value = category.id; categorySelect.append(option); }
            categorySelect.value = section.categoryId || layout.addonCategories[id] || '';
            categorySelect.addEventListener('change', () => {
              mutateLayout(persona.id, draft => {
                draft.groups.forEach(group => { group.addonIds = group.addonIds.filter(member => member !== id); });
                if (!draft.ungroupedOrder.includes(id)) draft.ungroupedOrder.push(id);
                if (categorySelect.value) draft.addonCategories[id] = categorySelect.value; else delete draft.addonCategories[id];
              }, 'Add-on category saved'); controller.render();
            });
            controls.querySelector('.pao-card-row').after(categorySelect);
          }
          select.addEventListener("change", () => {
            mutateLayout(persona.id, (draft) => {
              draft.groups.forEach((group) => {
                group.addonIds = group.addonIds.filter((item) => item !== id);
              });
              draft.ungroupedOrder = draft.ungroupedOrder.filter((item) => item !== id);
              delete draft.addonCategories[id];
              if (select.value) draft.groups.find(group => group.id === select.value)?.addonIds.push(id);
              else {
                draft.ungroupedOrder.push(id);
                if (section.categoryId) draft.addonCategories[id] = section.categoryId;
              }
            }, "Add-on moved");
            const group = layoutFor(persona.id).groups.find(item => item.id === select.value), addon = addonsFor(persona.id).find(item => item.id === id);
            if (group?.avatar && !addon?.avatar_image_id) {
              void (async () => {
                let updated;
                if (nativeCardFor(persona.id, id)?.querySelector('input[type="file"][class*="_avatarFileInput_"]') && typeof window.DataTransfer === "function") {
                  const imageId = group.avatar.avatar_crop_image_id || group.avatar.image_id;
                  const response = await fetch('/api/v1/images/' + encodeURIComponent(imageId), { credentials: 'same-origin' });
                  if (!response.ok) throw new Error('Could not read the group image.');
                  updated = await uploadVersionImage(persona.id, id, await response.blob(), imageId);
                  const member = personaAddons(updated, globals).find(addon => addon.id === id);
                  mutateLayout(persona.id, draft => { const target = draft.groups.find(item => item.id === group.id); if (target?.avatar) { target.avatar.members ||= {}; target.avatar.members[id] = { image_id: member.avatar_image_id, avatar_crop_image_id: member.avatar_crop_image_id || null }; } }, 'Group avatar inherited');
                } else updated = await fetchJson(avatarEndpoint(persona.id, id), { method: "PUT", body: JSON.stringify(group.avatar) });
                adoptPersona(updated); notice("Group avatar inherited");
              })().catch(error => notice("Add-on moved, but avatar could not be inherited: " + error.message));
            }
            controller.render();
          });
          const itemUp = controls.querySelector(".pao-up"), itemDown = controls.querySelector(".pao-down");
          itemUp.disabled = addonIndex === 0;
          itemDown.disabled = addonIndex === section.ids.length - 1;
          itemUp.addEventListener("click", () => {
            mutateLayout(persona.id, (draft) => {
              if (section.id)
                draft.groups.find((group) => group.id === section.id).addonIds = moveItem(section.ids, id, -1);
              else
                { const reordered = moveItem(section.ids, id, -1).slice(); draft.ungroupedOrder = draft.ungroupedOrder.map(member => section.ids.includes(member) ? reordered.shift() : member); }
            }, "Add-on order saved");
            controller.render();
          });
          itemDown.addEventListener("click", () => {
            mutateLayout(persona.id, (draft) => {
              if (section.id)
                draft.groups.find((group) => group.id === section.id).addonIds = moveItem(section.ids, id, 1);
              else
                { const reordered = moveItem(section.ids, id, 1).slice(); draft.ungroupedOrder = draft.ungroupedOrder.map(member => section.ids.includes(member) ? reordered.shift() : member); }
            }, "Add-on order saved");
            controller.render();
          });
          const chips = controls.querySelector(".pao-chips");
          for (const tag of layout.tagRules[id] ?? []) {
            const chip = make("span", "pao-chip", tag), x = make("button", "", "×");
            x.type = "button";
            x.addEventListener("click", () => {
              mutateLayout(persona.id, (draft) => {
                draft.tagRules[id] = (draft.tagRules[id] ?? []).filter((item) => item !== tag);
                if (!draft.tagRules[id]?.length)
                  delete draft.tagRules[id];
              }, "Trigger removed");
              controller.render();
            });
            chip.append(x);
            chips.append(chip);
          }
          const tagInput = controls.querySelector(".pao-tag-add .pao-input"), addTag = controls.querySelector(".pao-tag-add .pao-btn");
          const submitTag = () => {
            const value = tagInput.value.trim();
            if (!value)
              return;
            mutateLayout(persona.id, (draft) => {
              const current = draft.tagRules[id] ?? [];
              if (!current.some((tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase()))
                draft.tagRules[id] = [...current, value];
            }, "Trigger added");
            controller.render();
          };
          addTag.addEventListener("click", submitTag);
          tagInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submitTag();
            }
          });
        });
      });
      renderLibraryEditor(body, persona, layout, pairs, sections, top, controller, wrappers);
      rendering = false;
      restoreTextFocus(body, textFocus);
    }, destroy() {
      for (const wrapper of wrappers) for (const details of wrapper.querySelectorAll("details[data-pao-option-key]")) {
        if (details.open) expandedEditorOptions.add(details.dataset.paoOptionKey); else expandedEditorOptions.delete(details.dataset.paoOptionKey);
      }
      for (const wrapper of wrappers.splice(0)) {
        try {
          ctx.dom.uninject(wrapper);
        } catch {
          wrapper.remove();
        }
      }
      for (const { card } of pairs) {
        card.style.removeProperty("order");
        card.classList.remove("pao-collapsed-item", "pao-version-native-hidden", "pao-group-text-native-hidden", "pao-library-hidden");
        delete card.dataset.paoLibraryCard;
        delete card.dataset.paoAddonId; delete card.dataset.paoPersonaId;
      }
      for (const child of [...body.children]) {
        child.classList.remove("pao-native-section-hidden", "pao-library-native-add");
        child.style.removeProperty("order");
        child.style.removeProperty('grid-column'); child.style.removeProperty('grid-row');
      }
      body.classList.remove('pao-library-root','pao-library-browsing');
    } };
    editorControllers.set(body, controller);
    controller.render();
    for (const pair of pairs) if (textIds.has(pair.addon.id)) { pair.card.classList.add('pao-group-text-native-hidden'); pair.card.dataset.paoAddonId = pair.addon.id; pair.card.dataset.paoPersonaId = persona.id; }
    restoreTextFocus(body, previousTextFocus);
  };
  const mountProfileBindings = (section) => {
    const editor = section.closest('[class*="_editor_"]'), mount = editor?.querySelector('[data-spindle-mount="persona_editor_tab"][data-spindle-scope^="persona-editor:"]'), personaId = mount?.dataset.spindleScope?.split(":")[1] || "", persona = personas.find((item) => item.id === personaId);
    if (!persona)
      return;
    const views = personaAddons(persona, globals), layout = layoutFor(personaId), activeCharacterId = ctx.getActiveChat().characterId, signature = `${personaId}|${activeCharacterId || ""}|${characters.map((character) => `${character.id}:${character.name || ""}`).join("|")}|${JSON.stringify(characterPersonaBindings)}|${views.map((addon) => `${addon.id}:${addon.label}`).join("|")}|${JSON.stringify(layout.tagRules)}`, existing = profileControllers.get(section);
    if (existing) {
      const duplicateBindingRow = !!editor?.querySelector('[class*="_bindingRow_"]') && existing.wrappers.some((wrapper) => !!wrapper.querySelector(".pao-character-bind-row"));
      if (existing.signature !== signature || !existing.wrappers.some((wrapper) => wrapper.isConnected) || duplicateBindingRow) {
        existing.destroy();
        profileControllers.delete(section);
      } else
        return;
    }
    const wrappers = [];
    const controller = { signature, wrappers, render() {
      for (const wrapper of wrappers.splice(0)) {
        try {
          ctx.dom.uninject(wrapper);
        } catch {
          wrapper.remove();
        }
      }
      const currentLayout = layoutFor(personaId);
      if (editor && !editor.querySelector('[class*="_bindingRow_"]')) {
        const binding = ctx.dom.inject(section, '<div class="pao-character-bind-row"><button class="pao-btn pao-character-bind-button" type="button" title="Bind persona to character">\uD83D\uDD17</button><select class="pao-select pao-character-select" aria-label="Character to bind"><option value="">Choose character…</option></select><span class="pao-character-bind-label"></span></div>', "beforebegin");
        wrappers.push(binding);
        const bindButton = binding.querySelector(".pao-character-bind-button"), characterSelect = binding.querySelector(".pao-character-select"), bindLabel = binding.querySelector(".pao-character-bind-label");
        for (const character of characters) {
          const option = make("option", "", character.name || "Untitled character");
          option.value = character.id;
          characterSelect.append(option);
        }
        characterSelect.value = activeCharacterId && characters.some((character) => character.id === activeCharacterId) ? activeCharacterId : "";
        const updateBindingState = () => {
          const characterId = characterSelect.value, raw = characterId ? characterPersonaBindings[characterId] : undefined, boundId = typeof raw === "string" ? raw : raw?.personaId, isBound = boundId === personaId, name = characters.find((character) => character.id === characterId)?.name || "character";
          bindButton.classList.toggle("pao-bound", isBound);
          bindLabel.classList.toggle("pao-bound", isBound);
          bindLabel.textContent = characterId ? isBound ? `Bound to ${name}` : `Bind to ${name}` : "Choose a character";
          bindButton.title = characterId ? isBound ? `Unbind this persona from ${name}` : `Bind this persona to ${name}` : "Choose a character first";
        };
        characterSelect.addEventListener("change", updateBindingState);
        updateBindingState();
        bindButton.addEventListener("click", () => {
          const characterId = characterSelect.value;
          if (!characterId) {
            bindLabel.textContent = "Choose a character first";
            characterSelect.focus();
            return;
          }
          const raw = characterPersonaBindings[characterId], boundId = typeof raw === "string" ? raw : raw?.personaId, isBound = boundId === personaId, next = { ...characterPersonaBindings };
          if (isBound)
            delete next[characterId];
          else {
            const addonStates = Object.fromEntries(views.map((addon) => [addon.id, addon.enabled]));
            next[characterId] = Object.keys(addonStates).length ? { personaId, addonStates } : personaId;
          }
          characterPersonaBindings = next;
          fetchJson("/api/v1/settings/characterPersonaBindings", { method: "PUT", body: JSON.stringify({ value: next }) }).catch(() => {});
          controller.signature = "";
          controller.render();
          queueScan();
        });
      }
      const panel = ctx.dom.inject(section, '<div class="pao-profile-bind"><div class="pao-bind-title">Add-on auto-bindings</div><div class="pao-help">Create multiple independent character tag → persona add-on bindings.</div><div class="pao-bind-add"><input class="pao-input pao-bind-tag" list="pao-character-tags" placeholder="Character tag"><select class="pao-select pao-bind-addon" aria-label="Persona add-on"></select><button class="pao-btn pao-btn-primary pao-bind-button" type="button">Add binding</button></div><div class="pao-bind-rules"></div><div class="pao-status">Ready</div></div>', "beforeend");
      wrappers.push(panel);
      const tagInput = panel.querySelector(".pao-bind-tag"), addonSelect = panel.querySelector(".pao-bind-addon"), addButton = panel.querySelector(".pao-bind-button"), rules = panel.querySelector(".pao-bind-rules"), status = panel.querySelector(".pao-status");
      for (const addon of views) {
        const option = make("option", "", addon.label);
        option.value = addon.id;
        addonSelect.append(option);
      }
      addButton.disabled = views.length === 0;
      if (!views.length)
        status.textContent = "Create or attach a persona add-on first.";
      const addBinding = (event) => {
        event?.preventDefault();
        event?.stopPropagation();
        const tag = tagInput.value.trim(), addonId = addonSelect.value;
        if (!tag) {
          status.textContent = "Choose or enter a character tag first.";
          tagInput.focus();
          return;
        }
        if (!addonId) {
          status.textContent = "Choose an add-on first.";
          return;
        }
        if ((currentLayout.tagRules[addonId] ?? []).some((item) => item.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
          status.textContent = "That binding already exists.";
          return;
        }
        mutateLayout(personaId, (draft) => {
          draft.tagRules[addonId] = [...draft.tagRules[addonId] ?? [], tag];
        }, "Auto-bind added");
        controller.render();
      };
      addButton.addEventListener("click", addBinding);
      tagInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter")
          addBinding(event);
      });
      const addonById = new Map(views.map((addon) => [addon.id, addon]));
      for (const [addonId, tags] of Object.entries(currentLayout.tagRules)) {
        for (const tag of tags) {
          const row = make("div", "pao-bind-rule"), tagName = make("span", "pao-bind-value", tag), arrow = make("span", "pao-bind-arrow", "→"), addonName = make("span", "pao-bind-value", addonById.get(addonId)?.label || "Missing add-on"), remove = make("button", "pao-btn pao-btn-danger", "Remove");
          remove.type = "button";
          remove.addEventListener("click", () => {
            mutateLayout(personaId, (draft) => {
              draft.tagRules[addonId] = (draft.tagRules[addonId] ?? []).filter((item) => item !== tag);
              if (!draft.tagRules[addonId]?.length)
                delete draft.tagRules[addonId];
            }, "Auto-bind removed");
            controller.render();
          });
          row.append(tagName, arrow, addonName, remove);
          rules.append(row);
        }
      }
      document.addEventListener("pao:settings-saved", (event) => {
        const target = panel.querySelector(".pao-status");
        if (target)
          target.textContent = event.detail;
      }, { once: true });
    }, destroy() {
      for (const wrapper of wrappers.splice(0)) {
        try {
          ctx.dom.uninject(wrapper);
        } catch {
          wrapper.remove();
        }
      }
    } };
    profileControllers.set(section, controller);
    controller.render();
  };
  const mountChatPopover = (popover) => {
    const buttons = [...popover.querySelectorAll(':scope > button[class*="_popRowBtn_"]')], labels = buttons.map(addonLabelFromChatButton).filter(Boolean);
    if (!labels.length)
      return;
    const activeChat = chatSnapshots.get(currentChatId()), binding = characterPersonaBindings[activeChat?.character_id];
    const preferredPersonaId = activeChat?.metadata?.active_persona_id || (typeof binding === "string" ? binding : binding?.personaId) || activePersonaId;
    const scorePersona = persona => {
      const views = personaAddons(persona, globals), names = new Set(views.map(addon => addon.label)), matches = labels.filter(label => names.has(label)).length;
      return { persona, views, matches, score: matches * 100 + (persona.id === preferredPersonaId ? 1 : 0) };
    };
    const preferred = personas.find(persona => persona.id === preferredPersonaId);
    const preferredScore = preferred ? scorePersona(preferred) : null;
    const scored = preferredScore?.matches === labels.length ? preferredScore : personas.map(scorePersona).sort((a,b) => b.score - a.score)[0];
    if (!scored || scored.matches === 0)
      return;
    loadChatSnapshot();
    const layout = normalizeLayout(settings.personas[scored.persona.id], scored.views.map((addon) => addon.id)), labelQueues = new Map;
    for (const addon of scored.views)
      labelQueues.set(addon.label, [...labelQueues.get(addon.label) ?? [], addon]);
    const pairs = buttons.map((button) => ({ button, addon: labelQueues.get(addonLabelFromChatButton(button))?.shift() })).filter((pair) => !!pair.addon);
    const signature = `${scored.persona.id}|${pairs.map((pair) => pair.addon.id).join("|")}|${JSON.stringify(layout.groups)}|${JSON.stringify(layout.categories)}|${JSON.stringify(layout.addonCategories)}|${layout.collapsedCategoryIds.join(",")}|${layout.ungroupedOrder.join(",")}|${layout.collapsedGroupIds.join(",")}|${JSON.stringify(layout.variants)}|${JSON.stringify(chatSnapshots.get(currentChatId())?.metadata?.persona_addon_states?.[scored.persona.id])}|${JSON.stringify(chatSnapshots.get(currentChatId())?.metadata?.pao_variant_choices?.[scored.persona.id])}`, existing = chatControllers.get(popover);
    if (existing) {
      if (existing.signature !== signature || existing.nativeButtons.length !== buttons.length || buttons.some((button, index) => button !== existing.nativeButtons[index]) || existing.wrappers.some(wrapper => !popover.contains(wrapper))) {
        existing.destroy();
        chatControllers.delete(popover);
      } else
        return;
    }
    const wrappers = [];
    let choiceBusy = false, choiceStatus = "", disposed = false;
    const runChoice = action => {
      if (choiceBusy || disposed || destroyed) return;
      choiceBusy = true; choiceStatus = "Saving choice…"; controller.syncStatus();
      chooseAddon(scored.persona.id, action).then(() => { choiceStatus = ""; }).catch(error => { choiceStatus = error.message; }).finally(() => { choiceBusy = false; controller.syncStatus(); queueScan(); });
    };
    const interceptChoice = event => {
      const pair = pairs.find(item => item.button === event.target || item.button.contains(event.target));
      if (!pair) return;
      const current = layoutFor(scored.persona.id), group = current.groups.find(item => item.addonIds.includes(pair.addon.id));
      const conditionalSource = Object.values(current.variants).some(rule => conditionsFor(rule).some(condition => condition === "addon:" + pair.addon.id || (group && condition === "group:" + group.id)));
      const groupLinked = current.groups.some(item => item.baseAddonId && (item.addonIds.includes(pair.addon.id) || item.baseAddonId === pair.addon.id));
      const managedHelper = chatSnapshots.get(currentChatId())?.metadata?.pao_group_addons?.[scored.persona.id]?.[pair.addon.id];
      if (!group?.selectionSet && !conditionalSource && !current.variants[pair.addon.id] && !groupLinked && !managedHelper) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      const rule = current.variants[pair.addon.id];
      runChoice(rule ? { family: rule.family } : { addonId: pair.addon.id });
    };
    popover.addEventListener("click", interceptChoice, true);
    const controller = { signature, wrappers, nativeButtons: buttons, syncStatus() {
      if (disposed || destroyed || !popover.isConnected || chatControllers.get(popover) !== controller) return;
      let status = popover.querySelector('.pao-choice-status');
      if (!status && choiceStatus) {
        const host = ctx.dom.inject(popover, '<div class="pao-choice-status" role="status"></div>', 'beforeend');
        host.style.order = '2'; wrappers.push(host); status = host.querySelector('.pao-choice-status') || host;
      }
      if (status) { if (status.textContent !== choiceStatus) status.textContent = choiceStatus; status.hidden = !choiceStatus; }
      for (const button of popover.querySelectorAll('.pao-variant-choice')) button.disabled = choiceBusy || button.dataset.paoUnavailable === 'true';
    }, render() {
      // A save can finish after a scan replaced this controller. Never let its
      // completion recreate headings that the new controller already owns.
      if (disposed || destroyed || !popover.isConnected || chatControllers.get(popover) !== controller) return;
      for (const wrapper of wrappers.splice(0)) {
        try {
          ctx.dom.uninject(wrapper);
        } catch {
          wrapper.remove();
        }
      }
      const currentLayout = layoutFor(scored.persona.id), byId = new Map(pairs.map((pair) => [pair.addon.id, pair.button]));
      for (const { button } of pairs)
        button.classList.remove("pao-collapsed-item");
      popover.querySelectorAll(':scope > [class*="_popDivider_"],:scope > [class*="_quickSetName_"]').forEach((element) => element.classList.add("pao-native-section-hidden"));
      const states = effectiveChatStates(scored.persona.id, scored.views);
      const desired = chatSnapshots.get(currentChatId())?.metadata?.pao_variant_choices?.[scored.persona.id];
      for (const id of groupTextIds(currentLayout)) { byId.get(id)?.classList.add('pao-variant-hidden'); byId.delete(id); }
      for (const [id, rule] of Object.entries(currentLayout.variants)) if (rule.automatic) { byId.get(id)?.classList.add("pao-variant-hidden"); byId.delete(id); }
      for (const family of variantFamilies(currentLayout).filter(family => !family.automatic)) {
        const native = family.ids.filter(id => byId.has(id));
        if (!native.length) continue;
        const match = matchingVariant(currentLayout, family, states);
        const active = Array.isArray(desired) ? desired.includes(family.key) : family.ids.some(id => states[id]);
        const row = ctx.dom.inject(popover, '<button class="pao-variant-choice" type="button"><span class="pao-variant-label"></span><span class="pao-variant-state"></span></button>', "beforeend"); wrappers.push(row);
        const button = row.querySelector("button") || row;
        button.querySelector(".pao-variant-label").textContent = family.name;
        button.querySelector(".pao-variant-state").textContent = !match ? active ? "Waiting for age" : "Choose age first" : active ? "On" : "Off";
        button.setAttribute("aria-pressed", String(active && !!match));
        button.dataset.paoUnavailable = String(!match && !active);
        button.disabled = choiceBusy || (!match && !active);
        button.title = match ? "Uses " + (scored.views.find(addon => addon.id === match)?.label || family.name) : "Choose one matching age or context first";
        button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); runChoice({ family: family.key }); });
        for (const id of family.ids) { byId.get(id)?.classList.add("pao-variant-hidden"); byId.delete(id); }
        byId.set(native[0], row);
      }
      if (choiceStatus) { const status = ctx.dom.inject(popover, '<div class="pao-choice-status" role="status"></div>', "beforeend"); (status.querySelector(".pao-choice-status") || status).textContent = choiceStatus; status.style.order = "2"; wrappers.push(status); }
      const pickerLabels = new Map([...byId].map(([id,row]) => [id, row.querySelector('.pao-variant-label')?.textContent || scored.views.find(addon => addon.id === id)?.label || '']));
      const categories = categorySections(currentLayout);
      let selected = chatCategoryFilters.get(scored.persona.id) || "";
      if (selected && !categories.some(category => category.id === selected)) selected = "";
      chatCategoryFilters.set(scored.persona.id, selected);
      const countFor = category => (category.directIds || []).filter(id => byId.has(id)).length + category.groups.reduce((count, group) => count + group.addonIds.filter(id => byId.has(id)).length, 0);
      for (const { button, addon } of pairs) {
        button.classList.toggle("pao-variant-hidden", !!currentLayout.variants[addon.id] || groupTextIds(currentLayout).has(addon.id));
        button.classList.add("pao-category-hidden");
        button.classList.toggle("pao-chat-addon-nested", currentLayout.categories.length > 0);
      }
      const bulkHost = ctx.dom.inject(popover, '<div class="pao-chat-bulk"></div>', 'beforeend');
      bulkHost.style.order = '1'; wrappers.push(bulkHost);
      renderGroupBulkControls(bulkHost.querySelector('.pao-chat-bulk') || bulkHost, scored.persona.id, controller);
      popover.classList.add('pao-compact-picker');
      const compactHost = ctx.dom.inject(popover, '<div class="pao-compact-controls"><select class="pao-select" aria-label="Add-on category"></select><button class="pao-btn pao-icon" type="button" aria-label="Picker options" aria-expanded="false">⋯</button></div>', 'beforeend');
      compactHost.style.order = '1'; wrappers.push(compactHost);
      const compactSelect = compactHost.querySelector('select'), compactMenu = ctx.dom.inject(popover, '<div class="pao-compact-menu" hidden></div>', 'beforeend');
      compactMenu.style.order = '3'; wrappers.push(compactMenu);
      const menu = compactMenu.querySelector('.pao-compact-menu') || compactMenu;
      const movedBulk = bulkHost.querySelector('.pao-chat-bulk') || bulkHost; menu.append(movedBulk);
      const optionsButton = compactHost.querySelector('button');
      optionsButton.addEventListener('click', () => { menu.hidden = !menu.hidden; optionsButton.setAttribute('aria-expanded', String(!menu.hidden)); });
      for (const category of [{id:'', name:'All'}, ...categories]) {
        const count = category.id ? countFor(category) : byId.size;
        if (category.id === '__uncategorized__' && !count) continue;
        const option = make('option','',category.name + ' (' + count + ')'); option.value = category.id; compactSelect.append(option);
      }
      compactSelect.value = selected;
      compactSelect.addEventListener('change', () => { chatCategoryFilters.set(scored.persona.id, compactSelect.value); controller.render(); });
      if (currentLayout.categories.length) {
        const filtersHost = ctx.dom.inject(popover, '<div class="pao-category-filters" role="group" aria-label="Filter add-ons by category"></div>', "beforeend");
        const filters = filtersHost.querySelector(".pao-category-filters") || filtersHost;
        filtersHost.style.order = "1";
        filtersHost.style.position = "sticky"; filtersHost.style.top = "0"; filtersHost.style.zIndex = "2";
        wrappers.push(filtersHost);
        for (const category of [{ id: "", name: "All" }, ...categories]) {
          const count = category.id ? countFor(category) : byId.size;
          if (category.id === "__uncategorized__" && !count) continue;
          const chip = make("button", "pao-category-chip", category.name + " (" + count + ")");
          chip.type = "button"; chip.setAttribute("aria-pressed", String(selected === category.id));
          chip.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); chatCategoryFilters.set(scored.persona.id, category.id); controller.render(); });
          filters.append(chip);
        }
      }
      let order = 100;
      for (const category of categories) {
        if (selected && selected !== category.id) continue;
        const groups = category.groups.map(group => ({ ...group, ids: alphabeticalAddonIds(group.addonIds.filter(id => byId.has(id)), pickerLabels) })).filter(group => group.ids.length);
        const directIds = alphabeticalAddonIds((category.directIds || []).filter(id => byId.has(id)), pickerLabels);
        if (!groups.length && !directIds.length) continue;
        const categoryCollapsed = !selected && currentLayout.categories.length > 0 && currentLayout.collapsedCategoryIds.includes(category.id);
        if (currentLayout.categories.length && !selected) {
          const wrapper = ctx.dom.inject(popover, '<div class="pao-category-heading"><button class="pao-chat-category" type="button"><span class="pao-category-dot"></span><span class="pao-category-arrow"></span><span class="pao-category-name"></span><span class="pao-category-count"></span></button></div>', "beforeend");
          wrapper.style.order = String(order++); wrappers.push(wrapper);
          const button = wrapper.querySelector("button"); button.style.width = "100%";
          button.querySelector(".pao-category-arrow").textContent = categoryCollapsed ? "▸" : "▾";
          button.querySelector(".pao-category-name").textContent = category.name;
          button.querySelector(".pao-category-count").textContent = String(countFor(category));
          button.setAttribute("aria-expanded", String(!categoryCollapsed));
          button.addEventListener("click", event => {
            event.preventDefault(); event.stopPropagation();
            mutateLayout(scored.persona.id, draft => { draft.collapsedCategoryIds = categoryCollapsed ? draft.collapsedCategoryIds.filter(id => id !== category.id) : [...draft.collapsedCategoryIds, category.id]; }, categoryCollapsed ? "Category opened" : "Category closed"); controller.render();
          });
        }
        for (const id of directIds) {
          const row = byId.get(id); row.style.order = String(order++);
          row.classList.remove('pao-category-hidden', 'pao-chat-addon-nested');
          row.classList.toggle('pao-collapsed-item', categoryCollapsed);
        }
        for (const group of groups) {
          const collapsed = currentLayout.collapsedGroupIds.includes(group.id);
          const heading = ctx.dom.inject(popover, '<div class="pao-group-wrapper"><button class="pao-chat-group" type="button"><span class="pao-chat-arrow"></span><span class="pao-chat-name"></span></button></div>', "beforeend");
          heading.style.order = String(order++); wrappers.push(heading);
          heading.classList.toggle("pao-category-hidden", categoryCollapsed);
          const button = heading.querySelector("button");
          button.classList.toggle("pao-nested-group", currentLayout.categories.length > 0);
          button.querySelector(".pao-chat-arrow").textContent = collapsed ? "▸" : "▾";
          button.querySelector(".pao-chat-name").textContent = group.name;
          button.setAttribute("aria-expanded", String(!collapsed));
          button.addEventListener("click", event => {
            event.preventDefault(); event.stopPropagation();
            mutateLayout(scored.persona.id, draft => { draft.collapsedGroupIds = collapsed ? draft.collapsedGroupIds.filter(id => id !== group.id) : [...draft.collapsedGroupIds, group.id]; }, collapsed ? "Group opened" : "Group closed"); controller.render();
          });
          for (const id of group.ids) {
            const row = byId.get(id); row.style.order = String(order++);
            row.classList.remove("pao-category-hidden");
            row.classList.toggle("pao-collapsed-item", categoryCollapsed || collapsed);
          }
        }
      }
    }, destroy() {
      disposed = true;
      popover.removeEventListener("click", interceptChoice, true);
      for (const wrapper of wrappers.splice(0)) {
        try {
          ctx.dom.uninject(wrapper);
        } catch {
          wrapper.remove();
        }
      }
      for (const { button } of pairs) {
        button.style.removeProperty("order");
        button.classList.remove("pao-collapsed-item", "pao-category-hidden", "pao-chat-addon-nested", "pao-variant-hidden");
      }
      popover.querySelectorAll(".pao-native-section-hidden").forEach((element) => element.classList.remove("pao-native-section-hidden"));
      popover.classList.remove('pao-compact-picker');
    } };
    chatControllers.set(popover, controller);
    controller.render();
  };
  const scan = () => {
    scanQueued = false;
    if (versionEditing) return;
    messagePersonaDetails?.scan();
    for (const [body, controller] of [...editorControllers])
      if (!body.isConnected) {
        controller.destroy();
        editorControllers.delete(body);
      }
    for (const [popover, controller] of [...chatControllers])
      if (!popover.isConnected) {
        controller.destroy();
        chatControllers.delete(popover);
      }
    for (const [section, controller] of [...profileControllers])
      if (!section.isConnected || !controller.wrappers.some((wrapper) => wrapper.isConnected)) {
        controller.destroy();
        profileControllers.delete(section);
      }
    let list = document.getElementById("pao-character-tags");
    if (!list) {
      list = make("datalist");
      list.id = "pao-character-tags";
      document.body.append(list);
      disposers.push(() => list?.remove());
    }
    const tagSignature = characterTags.map((item) => `${item.tag}:${item.count}`).join("|");
    if (list.dataset.signature !== tagSignature) {
      list.replaceChildren();
      for (const item of characterTags) {
        const option = make("option");
        option.value = item.tag;
        option.label = `${item.count} character${item.count === 1 ? "" : "s"}`;
        list.append(option);
      }
      list.dataset.signature = tagSignature;
    }
    const editorAnchors = [...document.querySelectorAll('input[class*="_addonLabelInput_"],button[class*="_sectionAddBtn_"]')], bodies = new Set(editorAnchors.map((anchor) => anchor.closest('[class*="_body_"]')).filter((body) => !!body));
    for (const body of bodies)
      mountEditor(body);
    for (const section of document.querySelectorAll('div[class*="_tagBindingSection_"]'))
      mountProfileBindings(section);
    for (const header of document.querySelectorAll('div[class*="_addonPopoverHeader_"]'))
      if (header.parentElement)
        mountChatPopover(header.parentElement);
  };
  const queueScan = () => {
    if (!scanQueued) {
      scanQueued = true;
      requestAnimationFrame(scan);
    }
  };
  async function resolveChatContext(includeCharacter = false) {
    const chatId = currentChatId();
    if (!chatId)
      return null;
    const chat = await fetchJson(`/api/v1/chats/${chatId}?messages=false`);
    let personaId = typeof chat.metadata?.active_persona_id === "string" ? chat.metadata.active_persona_id : "";
    if (!personaId) {
      const binding = characterPersonaBindings[chat.character_id];
      personaId = typeof binding === "string" ? binding : binding?.personaId || "";
    }
    if (!personaId) {
      try {
        personaId = String((await fetchJson("/api/v1/settings/activePersonaId")).value || "");
      } catch {
        return null;
      }
    }
    let persona = personas.find((item) => item.id === personaId);
    if (!persona)
      persona = await fetchJson(`/api/v1/personas/${personaId}`);
    const character = includeCharacter && chat.character_id ? await fetchJson(`/api/v1/characters/${chat.character_id}`).catch(() => null) : null;
    const binding = characterPersonaBindings[chat.character_id];
    const boundStates = binding?.personaId === persona.id ? binding.addonStates || {} : {};
    return { chat, persona, character, addons: personaAddons(persona, globals).map(addon => ({ ...addon, enabled: boundStates[addon.id] ?? addon.enabled })) };
  }
  async function applyTagAutomation() {
    if (automationBusy || destroyed || choicePending || versionEditing) return;
    automationBusy = true;
    try {
      const context = await resolveChatContext(true);
      if (!context || destroyed || currentChatId() !== context.chat.id || choicePending) return;
      const { chat, persona, addons } = context, metadata = chat.metadata || {};
      if (groupTextIds(layoutFor(persona.id)).size) await ensureGroupTextOrder(persona.id);
      const layout = normalizeLayout(settings.personas[persona.id], addons.map(addon => addon.id));
      chatSnapshots.set(chat.id, chat); queueScan();
      const tagged = context.character ? resolveTagRuleStates(layout, context.character.tags || []) : {};
      if (!Object.keys(tagged).length && !Object.keys(layout.variants).length && !layout.groups.some(group => group.baseAddonId) && !Object.keys(metadata.pao_group_addons?.[persona.id] || {}).length) return;
      const effective = Object.fromEntries(addons.map(addon => [addon.id, metadata.persona_addon_states?.[persona.id]?.[addon.id] ?? addon.enabled === true]));
      const next = { ...effective }, families = variantFamilies(layout);
      let order = uniqueStrings(metadata.persona_addon_toggle_order?.[persona.id]);
      const wanted = new Set((metadata.pao_variant_choices?.[persona.id] || families.filter(family => family.ids.some(id => effective[id])).map(family => family.key)));
      for (const [id, enabled] of Object.entries(tagged)) {
        if (layout.variants[id]) continue;
        next[id] = enabled;
        if (effective[id] !== enabled) order = [...order.filter(item => item !== id), id];
      }
      for (const family of families) {
        const ruled = family.ids.filter(id => id in tagged);
        if (ruled.length) { if (ruled.some(id => tagged[id])) wanted.add(family.key); else wanted.delete(family.key); }
      }
      const plan = planAddonChoice(layout, addons, next, order, [...wanted], { reconcile: true, baselineOverrides: tagged }, metadata.pao_group_addons?.[persona.id]);
      const changed = Object.keys(plan.states).some(id => plan.states[id] !== effective[id]);
      if (!changed && JSON.stringify(plan.order) === JSON.stringify(metadata.persona_addon_toggle_order?.[persona.id] || []) && JSON.stringify(plan.families) === JSON.stringify(metadata.pao_variant_choices?.[persona.id] || []) && JSON.stringify(plan.groupAddons) === JSON.stringify(metadata.pao_group_addons?.[persona.id] || {})) return;
      if (choicePending || destroyed || currentChatId() !== chat.id) return;
      await commitChoicePlan(context, plan);
    } catch (error) {
      notice("Could not apply add-on rules: " + error.message);
    } finally {
      automationBusy = false;
    }
  }
  const refreshData = async () => {
    const refresh = ++refreshRevision;
    const revision = settingsRevision;
    const mayReplaceSettings = !settingsDirty;
    const nextPersonas = await listAll("/api/v1/personas");
    const [globalResult, charactersResult, tagResult, settingResult, activePersonaResult, characterBindingsResult] = await Promise.allSettled([listAll("/api/v1/global-addons"), listAll("/api/v1/characters"), fetchJson("/api/v1/characters/tags"), fetchJson(`/api/v1/settings/${encodeURIComponent(SETTING_KEY)}`), fetchJson("/api/v1/settings/activePersonaId"), fetchJson("/api/v1/settings/characterPersonaBindings")]);
    // A slow earlier refresh must never replace a newer refresh or local edit.
    if (destroyed || refresh !== refreshRevision)
      return;
    personas = nextPersonas;
    if (globalResult.status === "fulfilled")
      globals = globalResult.value;
    if (charactersResult.status === "fulfilled")
      characters = charactersResult.value;
    if (tagResult.status === "fulfilled")
      characterTags = Array.isArray(tagResult.value) ? tagResult.value : tagResult.value?.data ?? [];
    if (mayReplaceSettings && !settingsDirty && revision === settingsRevision && settingResult.status === "fulfilled")
      settings = normalizeSettings(settingResult.value.value);
    activePersonaId = activePersonaResult.status === "fulfilled" && typeof activePersonaResult.value.value === "string" ? activePersonaResult.value.value : "";
    characterPersonaBindings = characterBindingsResult.status === "fulfilled" && characterBindingsResult.value.value && typeof characterBindingsResult.value.value === "object" ? characterBindingsResult.value.value : {};
    messagePersonaDetails?.invalidate();
    queueScan();
    applyTagAutomation();
  };
  messagePersonaDetails = createUserPersonaDetails(ctx, {
    getPersonas: () => personas,
    activePersona: () => {
      const chat = chatSnapshots.get(currentChatId()), binding = characterPersonaBindings[chat?.character_id || ctx.getActiveChat?.()?.characterId];
      if (!chat && currentChatId()) loadChatSnapshot();
      return chat?.metadata?.active_persona_id || (typeof binding === 'string' ? binding : binding?.personaId) || activePersonaId;
    }
  });
  disposers.push(() => messagePersonaDetails.destroy());
  const repairTextOrderAfterNativeEdit = event => {
    if (versionEditing || destroyed || event.target?.closest?.('[data-spindle-ext]')) return;
    const card = event.target?.closest?.('[data-pao-addon-id]'), personaId = card?.dataset.paoPersonaId;
    if (!personaId || !groupTextIds(layoutFor(personaId)).size) return;
    clearTimeout(textOrderTimer);
    textOrderTimer = setTimeout(() => {
      const task = groupTextChain.then(async () => { await waitForNativeDraft(personaId); await ensureGroupTextOrder(personaId); });
      groupTextChain = task.catch(error => notice('Group text order could not be saved: ' + error.message));
    }, 700);
  };
  document.addEventListener?.('input', repairTextOrderAfterNativeEdit, true);
  document.addEventListener?.('click', repairTextOrderAfterNativeEdit, true);
  disposers.push(() => { document.removeEventListener?.('input', repairTextOrderAfterNativeEdit, true); document.removeEventListener?.('click', repairTextOrderAfterNativeEdit, true); clearTimeout(textOrderTimer); for (const record of groupTextDrafts.values()) clearTimeout(record.timer); });
  const observer = new MutationObserver(queueScan);
  observer.observe(document.body, { childList: true, subtree: true });
  disposers.push(() => observer.disconnect());
  refreshData().catch(() => queueScan());
  const interval = window.setInterval(() => {
    applyTagAutomation();
  }, 2500);
  disposers.push(() => window.clearInterval(interval));
  for (const event of ["CHAT_SWITCHED", "CHARACTER_EDITED", "PERSONA_CHANGED", "SETTINGS_UPDATED"])
    disposers.push(ctx.events.on(event, () => {
      lastAutomationSignature = "";
      chatSnapshots.clear();
      if (event === "PERSONA_CHANGED" || event === "CHAT_SWITCHED" || event === "SETTINGS_UPDATED")
        refreshData();
      else
        applyTagAutomation();
    }));
  return () => {
    destroyed = true;
    for (const controller of editorControllers.values())
      controller.destroy();
    for (const controller of chatControllers.values())
      controller.destroy();
    for (const controller of profileControllers.values())
      controller.destroy();
    for (const dispose of disposers.reverse()) {
      try {
        dispose();
      } catch {}
    }
  };
}
export {
  setup
};

# Persona Add-on Organizer

An independent, unofficial extension compatible with Lumiverse.

## Library and inspector + compact picker (2.14.0)

The Add-Ons editor now uses a category/group library and a focused inspector. On desktop, browse the library on the left and edit on the right. On mobile, choose a group, then use the back arrow to return to the library. Categories start collapsed when opening the editor. Search finds groups and individual add-ons, including add-ons placed directly in categories.

- **Text & choices** holds the shared group text and the group's alphabetically sorted add-ons. Open a choice to use its existing native text, enabled-state, avatar, outlet, category/group, and trigger-tag controls. Native cards retain their original DOM parent and handlers.
- **Images** holds the group avatar and existing nested image versions. **Rules** holds the exclusive selection set plus group rename, category, order, and delete controls.
- **Organize** holds category creation, renaming, ordering, removal, group creation, and expand/collapse controls. **Tag bindings** is available from the library. Existing global-library and attachment actions remain available.
- **+** creates a native add-on. When opened from a group or direct category, the new add-on is placed there.

The chat picker stays inline with a compact category selector instead of wrapping category chips and a permanent expand/collapse toolbar. Extra expand/collapse actions are under **⋯**. The list height is capped on mobile, and group/family selection, age-dependent avatars, and chat-specific states continue to work.

The persona page is unchanged. All new surfaces use the existing Lumiverse theme variables; no new colour palette, font, permissions, extension identifier, or storage key is introduced. Browsing the library and switching inspector tabs do not rewrite saved settings.

## Grouped prompt order and collapsed editor (2.13.1)

Group text and its main choices stay together before unrelated add-ons in the native persona prompt:

```text
[main description]
[group text]
[selected add-on from that group]
[all other add-ons]
```

With several groups containing text, each group forms its own block: group A text and selected choices, then group B text and selected choices, followed by unrelated add-ons. Unrelated add-ons keep their relative order. Ordering updates native local add-on sort positions and is stable across repeated reconciliation; add-on content and enabled states are not rewritten by the ordering pass.

Every newly opened Add-Ons editor starts with group sections, direct category sections, and Ungrouped collapsed. Open an individual section or use **Expand all**. Expansions remain while that editor is open, including during saves and refreshes; closing and reopening starts collapsed again. Opening the editor does not itself rewrite saved settings or change enabled add-ons.

## Group add-on text (2.13.0)

The group add-on dropdown is replaced by **Group add-on text** inside **Group options & avatar**. Type the common description directly into this multiline field. It saves automatically after a short pause or when you leave the field; **Save group text** also saves immediately and retries an interrupted save. The status below the field reports saving, success, or a problem.

While a main choice from that group is enabled, the native persona is assembled as:

```text
[main persona description]
[group add-on text]
[selected add-on text]
```

Paragraphs and macros such as `{{user}}` are preserved. The common text is stored as one normal persona add-on managed by the extension. Its native sort order places it immediately before its group's choices, so the order is used in actual `{{persona}}` prompt construction, not just the displayed editor. Main persona descriptions and individual add-on bodies are not rewritten or combined on disk.

The managed record is edited through the group text field and hidden from the ordinary add-on list/picker. Editing reuses its ID. Clearing the field clears its content and automatic activation without deleting the reusable record. It does not get an avatar, and your existing group images and image sub-versions keep their priority. Content activates only in chats with a main choice in that group.

Text drafts are also saved with the group layout before native add-on synchronization. If native creation or synchronization fails, the text remains in the field and saved layout; fix the reported issue and use **Save group text**. Existing 2.12 linked add-ons are preserved; their content appears in the field, and editing creates a managed group-text copy rather than overwriting the original linked add-on.

## Earlier linked group add-ons (2.12.0)

Version 2.12 used an **Automatic group add-on** dropdown. Existing assignments remain compatible, but new group content is entered directly in the 2.13 text area above.

For example, assign **Adult base** to your **Adult** group. Selecting **18**, **21**, or **25** in chat enables both the age and **Adult base**. Switching to a Teen group replaces the automatic Adult base with the Teen group's assigned add-on. It applies to any new main choices added to that group later, too.

- Main choices remain selected normally. The shared add-on supplies its own content once; nothing is copied into every member's text.
- When the last main choice is off, the add-on returns to its prior manual state. Something already enabled manually stays enabled.
- Several groups may share one add-on. It stays on while any of those groups is active, without being included more than once.
- Local and attached global add-ons can be selected. Conditional versions and image-only nodes are not eligible as shared content; a resolved conditional main choice can still activate its group's shared content.
- A shared add-on can live inside or outside its group, but is not itself a main choice for that group. Automatic helpers do not chain into other groups or image-version rules. Select your actual age/species/etc. to activate those contexts.
- Group avatars and nested image versions keep priority over any image on the shared content add-on.
- While a group requires its shared add-on, switching the shared add-on off directly shows an explanation. Turn off the group's main choices or clear the assignment instead.

Changes use the existing single chat-metadata save, with prior manual state tracked per chat/persona. Persona-wide defaults and other chats are not toggled. Removing an assignment or group cleans up its previous automatic state the next time that chat is reconciled. Existing categories, groups, images, and the 2.11.0 message persona displays are retained.

## Install from GitHub

In Lumiverse, open Extensions, choose Add Extension, and paste:

https://github.com/clovergirl99/persona-addon-organizer

Install and enable the extension. Grant its requested permissions if prompted.

The checked-in frontend.js includes the current extension and persistence fixes. spindle.json points to it directly, so no build step is needed. The original 2.3.1 ZIP is retained as an archive. Use the GitHub installer for the current version. Run npm ci and npm test to run the category UI and persistence regression tests.

---

## User message persona details (2.11.0)

Angel's Grimoire can show the persona's saved **Short title / tagline** under the
user identity and a **Dreaming of** disclosure containing the persona's saved
description. Edit both fields in Lumiverse's normal persona editor. This display
is read-only and does not alter messages, prompts, add-ons, or persona data.

Import the updated Grimoire theme JSON and update this extension from GitHub.
Other themes remain unchanged: the message display is enabled only where the
computed CSS property `--ag-user-persona-details` equals `1`. Themes can style
`.pao-message-persona-host`, `.pao-persona-tagline`, `.pao-persona-dreaming`, and
`.pao-persona-description`. Keep the description in normal document flow so its
native disclosure can expand the portrait frame on desktop and mobile.

Persona identity comes from the message's explicit persona ID or native persona
avatar URL, falling back to the active chat's persona binding. Saved title and
description fields are rendered as plain text. Requests are shared by persona;
repeat scans preserve the open state and do not create another observer or timer.


# Persona Add-on Organizer

## 2.6.0 — Nested image sub-versions

Build separate avatar trees under each age's existing add-ons. Every version has **Add sub-version**, so you can keep adding levels; there is no fixed depth limit. Names and extra choices are yours: Bunny, Cat, Victorian, Maid, or any other add-on.

For example:

```text
Adults / Avatars / Adult Victorian   (adult Victorian base image)
  + Bunny                           (adult Victorian bunny image)
    + Maid                          (adult Victorian bunny maid image)
      + Ribbon                      (another matching image)
  + Cat                             (adult Victorian cat image)
Teens / Avatars / Teen Victorian     (its own teen Victorian base image)
  + Bunny                           (its own teen Victorian bunny image)
    + Maid                          (its own further version)
```

### Add versions to your existing layout

1. Keep your **Adults**, **Teens**, **Preteens**, **Children**, and other categories, and the **Avatars** groups inside them. You do not need to recreate your add-ons.
2. If you want one **Victorian** choice to switch with age, configure the existing Adult Victorian / Teen Victorian / etc. add-ons with the same shared choice name **Victorian**, each available for its corresponding age group. Do the same for Bunny, Cat, or other age-specific text add-ons, using the conditional-choice setup below. Put your actual age choices in groups sharing the exclusive selection set **Age**.
3. Under **Adult Victorian**, open **Image sub-versions** → **Add sub-version**. Choose **Choice: Bunny** (or an exact add-on such as **Adult Bunny**), optionally name it, select its picture, and click **Add sub-version**.
4. The new version has its own **Add sub-version** control. Add a **Maid** requirement and its picture, then continue beneath that for more combinations. Add sibling branches for Cat and other choices using the parent's control.
5. Repeat beneath each age's Victorian base for its own images. A shared Bunny choice automatically resolves to the selected age's Bunny add-on.

Each image-only version requires its parent **and** its extra choice. You still select your normal add-ons in the chat picker; image versions activate automatically and do not repeat their description text. The deepest matching branch supplies the image. An imageless version keeps its nearest available parent image. Turning off a requirement disables all dependent versions; changing age cannot retain a different age's branch.

Version names, parents, extra choices, and pictures can be edited. **Remove branch** removes that image version and its descendants, preserving the original parent and extra add-ons. Unlinked versions whose parent was deleted are shown in the editor so they can be reparented. Uploads and deletions use the native editor's actions to keep its saved draft consistent with later edits. Group avatar changes preserve the pictures on image sub-versions.

Update from GitHub and reload Lumiverse. Existing categories, groups, tag bindings, conditional choices, and saved settings are retained. `npm test` covers nested matching, age switching, parent-image fallback, cycles, arbitrary nesting, and the earlier persistence fixes.

## 2.5.0 — Group avatars and conditional choices

Choose an age once, then choose **Cat demihuman**: the picker activates only its matching child, teen, or adult version. If that version has its own native add-on avatar, that image wins. Otherwise the enabled age add-on's avatar stays in effect.

### Set up the age groups

1. In the Persona Add-Ons editor, put your specific ages in the **Adult**, **Teen**, and **Child** groups.
2. Open **Group options & avatar** beneath each group heading. Give all three groups the same **Exclusive selection set** name, such as `Age`. Choosing an age now turns off the other ages in that set. Ordinary groups are unchanged unless you assign a set name.
3. Use **Upload group avatar** to assign one image to every add-on in a group, or select an existing add-on's avatar and choose **Use avatar**. Groups need at least one add-on for this operation. You can still give individual add-ons custom images afterwards using Lumiverse's native avatar controls.

### Link the age-specific versions

Keep your three Cat versions in a separate group, such as **Demihuman**. Under each add-on, open **Conditional version (optional)**:

| Actual add-on | Shared choice name | Available when |
| --- | --- | --- |
| Adult cat | Cat demihuman | Group: Adult |
| Teen cat | Cat demihuman | Group: Teen |
| Child cat | Cat demihuman | Group: Child |

All versions use the same shared choice name. The toolbar picker shows one **Cat demihuman** choice and selects the correct version by ID. A condition can target a whole group or an exact add-on if you keep ages together in one group. Add any age-specific Cat images with each version's native avatar control; leave an image unset to fall back to the selected age avatar.

### In the chat picker

- Select **Adult → your specific age**, then **Cat demihuman**. Only the adult Cat content is enabled, alongside the selected age and other unrelated add-ons.
- Changing the age switches an already-selected Cat choice to the matching version automatically, including its avatar.
- If no matching version exists, the incompatible version turns off and the choice waits for a supported age. It never substitutes another age's version.
- Turning the shared choice off keeps it off when you change ages.
- Selections are stored per chat and persona; the persona's default enabled states and other chats are preserved. Avatar assignments belong to the persona's add-ons, as they do in Lumiverse's native avatar editor.
- A newly moved add-on inherits its group's image if it has no image of its own. **Clear group avatar** removes matching group images while retaining later individual overrides.
- Existing categories, groups, tag bindings, and saved IDs are retained. Update from GitHub and reload; do not uninstall or reset settings. Group images use Lumiverse's native add-on avatar support.

## 2.4.1

- Uses Lumiverse's `ctx.uuid.v4()` for new group and category IDs, fixing the blocked-capability error after the Lumiverse update and supporting HTTP/LAN access.
- Existing categories, groups, add-ons and saved IDs are preserved. Update from GitHub and reload Lumiverse; no settings reset is needed.

## 2.4.0

- Adds categories above existing groups: Category → Group → Add-on.
- Create, rename, reorder, and delete categories in the Persona Add-Ons editor.
- Assign each group using its Category selector, or choose a category when creating a group.
- Chat toolbar picker has All/category filter chips, category counts, and independently collapsible category and group headings.
- Existing groups start under Uncategorized. Deleting a category preserves its groups and add-ons.
- Keeps the 2.3.2 persistence fix. Update from GitHub and reload Lumiverse; no uninstall or settings reset is needed.

## 2.3.2

- Prevents background settings refreshes from undoing group deletion, creation, and add-on moves while saves are queued.
- Ignores responses from superseded refreshes.
- Keeps the current layout when a settings refresh fails or a save has not succeeded.
- Includes regression tests for overlapping reads and writes.

Update this extension from its GitHub repository in Lumiverse, then reload or toggle it off and on. The identifier and settings key are unchanged, so saved layouts are retained.

## 2.3.1

- Preserves Lumiverse's native **Bind to Character** row when available.
- Restores a compatible character picker and bind/unbind button when the
  native row is absent, including outside an active character chat.
- Character bindings keep a snapshot of the persona add-on states, matching
  Lumiverse's native behavior.

## 2.3.0

- Added the multi-rule add-on binding controls directly inside the native
  Persona tab's **Tag Auto-Bind** panel.
- The currently edited persona is resolved from Lumiverse's native persona
  editor scope, so the correct add-ons appear even when it is not active.

## 2.2.0

- Added a multi-rule **Add-on tag auto-bind** builder directly to the native
  Persona Add-Ons editor.
- Each character tag → add-on binding is independent, and any number of
  bindings can coexist.
- Existing per-add-on trigger controls remain available and use the same rules.

## 2.1.0

- Group headings can now be toggled open and closed in both the Persona
  Add-Ons editor and the chat typing-bar Add-Ons menu.
- The collapsed state is saved per persona and restored when reopened.

## 2.0.2

- Fixed **Add group** not responding because Lumiverse strips form elements
  from extension-injected HTML before event handlers are attached.

## 2.0.1

- Fixed the **Add group** control by using a real form submission handler.
- Added a compatible group-ID fallback for browsers without `crypto.randomUUID`.

## 2.0.0

- Removed the separate organizer drawer and separate chat action.
- Groups and management controls now live directly in the native Persona
  Add-Ons editor.
- The native Persona Add-Ons menu beside the chat input now uses the same
  group headings and add-on order.

An unofficial Lumiverse Spindle extension for organizing persona add-ons.

## Features

- Create custom groups such as **Ages**, **Personality**, or **Appearance**.
- Reorder groups and reorder add-ons inside each group.
- Move add-ons between groups without changing their content.
- Assign any number of character-tag triggers to each add-on.
- Activate every matching add-on together when a character chat opens.
- Leave add-ons without trigger tags under normal manual control.
- Open the normal **Persona Add-Ons** button beside the chat input to toggle
  add-ons using the saved group layout.
- Works with persona-specific and attached global add-ons.

The extension stores only organization and trigger rules. Existing persona
add-ons and character tags remain owned by Lumiverse.

## Install

Install from the GitHub repository URL through Lumiverse's extension manager and enable it. Open a
persona's normal **Add-Ons** editor to create groups, order add-ons, and assign
trigger tags.

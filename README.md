# Crab-Bubble

Multilingual browser trainer for **Fishing Crab Adventure** ([https://cubk.cn/rust-adventure/](https://cubk.cn/rust-adventure/)).

## Quick Install

- **Userscript (Recommended)**: Install [Crab-Bubble.user.js](https://github.com/ABKQPO/Crab-Bubble/releases/latest/download/Crab-Bubble.user.js) with Tampermonkey / Violentmonkey / ScriptCat / Safari Userscripts.
- **Bookmarklet**: Copy [Crab-Bubble.bookmarklet.txt](https://github.com/ABKQPO/Crab-Bubble/releases/latest/download/Crab-Bubble.bookmarklet.txt) as a browser bookmark URL and click it on the game page.
- **DevTools Console**: Paste [Crab-Bubble.min.js](https://github.com/ABKQPO/Crab-Bubble/releases/latest/download/Crab-Bubble.min.js) into F12 Console.

> Desktop hotkey: **`INS`** (Windows/Linux) or **`Right Shift`** (macOS); drag the resize handle (or use the arrow keys; double-click to reset) to resize the panel. On mobile, tap the floating crab to open the panel, or drag to reposition it.

## Features

The panel uses the same settings across runs. Actions depend on the controls and data the game exposes. Server-managed values may be read-only or change with the next battle update.

- **Combat & Effects**
  - `God Mode`, `One-Hit Kill`, `No Popups`, `No Ads`, `No Junk Cards` (also blocks Chapter 2 permanent `debt` & MadIndie `dk_slop` babble), `Infinite Compute` (0-cost plays), `Damage Mult` (`1x` – `20x`, also amplifies Ultraman valuation crashes)
  - **No Ads** blocks forced shake ads along with their Compute or HP penalties, and lets you claim the vending machine’s random ad discount without playing a video (preserving the one-discount limit). Popups and Junk cards remain independently toggleable.
  - Edit Block and status effect stacks on yourself or any selected enemy during battle from the **Effects** tab.
  - `Instant Win` (handles normal enemies, C++ `cheater` BSOD kill, Omega phase 2, Ultraman bankruptcy, and Dark Mode multi-wave evacuation/rescue cleanly), `+999 Block`, `Draw +3`, `+3 Compute`, `Clear Popups & Debuffs` (also clears `cite` fake rules, `deadlock` locks, and MadIndie masks/`dk_slop`)
- **Defend the Server**
  - Enter a tower run and open **Combat**. Auto Battle uses the active character's hand and energy. Select movement and ultimates separately. Manual input takes priority.
  - Auto-gather routes to salvageable obstacles between waves. Auto-restock picks up supplies at the base or a depot and delivers them to buildings. Kills already credit loot to stock.
  - In solo play, edit individual materials, set all amounts, restore structures, reload weapons, upgrade defenses or call the next wave. Auto-build spends stock and is off by default. Auto-pick can skip unsuitable cards and is also off by default.
  - Room actions use your seat. Shared stock is read-only and spectators send no actions. Save exports include the separate tower slot.
- **Add & Deck**
  - Browse and filter cards across all four chapters (including production variants) with live card previews; add base or upgraded copies to your hand or deck, or redraw your hand on demand.
  - Upgrade, downgrade, or remove individual cards, upgrade or revert the entire deck at once, and purge Junk cards.
  - Search relics by name and preview their effects before adding one or unlocking all of them.
- **Run**
  - Live `HP` (`Set` / `Max` / `Heal`, also refills Dark Mode flashlight to 100%) and `Gold` (`Set` / `+10K` / `99K`) editor
  - `Freeze Foes (No Aggro)`, `Infinite Flashlight` (0 drain on walk, dig, and light cards), `Reveal Map`, `Unlock Gates`, `Reset Shops & Events`
  - Chapter-grouped Boss Fight selector (`[Ch1]` React / K8s / Arch / C++ / Omega, `[Ch2]` Indie / Vibe / Agent / Ultraman / Painter, `[Dark]` MadIndie)
- **AGI**
  - **Battle**
    - `Play Advisor (Hints)` — live floating combat recommendations (`PLAY` + reason tag on card, `TARGET` on enemy, `PICK` on secondary card, `USE TAB` / `GEN #1`, `CLOSE`, `END TURN`) powered by the exact same battle AI without auto-playing cards
    - `Auto Battle` — optional independent switch to automatically execute the recommended combat actions (covers Chapter 1, Hard Mode, Chapter 2, Dark Mode Blackout, and Open-Weights NG+: lethal targeting, threat-aware defense incl. `confuse`/`inject`, power/buff/craft/fork/shorting/`ds_*` sequencing, smart Tab completion, zombie `vuln` anti-revive & multi-card `lunge` interrupt, `dk_slop` skip, `painter` fan armor, flashlight/wear awareness, popup closing, `clone`/`fork_fork`/`transmute`/`x_paste` picking, C++ `nullptr`/buffer-overflow BSOD, Omega `d_catch`/`d_todo`, Agent `inj_system`, Ultraman shorting & coup bounce, Vim `quit3`)
    - In Alameda battles, both modes track hunt timers, bet settlements, shield decay and energy recovery. They reserve energy for defense or a liquidation combo and account for the different payout rules in Pure mode.
  - **Deck Advisor**
    - `Enable Advisor` with toggleable sub-advisors: `Card & Relic Picks` (rewards, shops, vending machines, Endless Loop routes, and Hard Mode AI Forge prompt selection + generated card `TAKE` / `REDO` / `DROP` bug decoding), `Upgrade Cards` (press bench), and `Remove & Copy Cards` (shredder/copy bench) — context-aware across deck synergies, relics, HP/battery/gold, Hard Mode AI bugs (plain & corporate slop), and remaining map foes/bosses
- **Misc**
  - `Game Speed` (`1.00x` – `5.00x`), `Full brightness in the dark` (restores full overworld & battle lighting and enemy visibility), `Disable visual effects`, and a top-right status bar (showing `Light: XX%` in Dark Mode and `HINTS` / `AUTO` in battle)
  - **Save Manager**: export all or selected local saves as JSON, preview and selectively overwrite slots from the title screen (with automatic pre-import backup and rollback on failure), and edit HP/Gold directly on local saves
  - `Unlock Codex`, `Unlock achievements`, and `Unlock all modes` across all four chapters and alternate modes, plus 2-click confirmed run and permanent-progress resets

## Co-op

Auto Battle and the advisors use your seat's hand, class and current stats. Targeted support cards carry the teammate selection with the play. During a reconnect, automation waits for the battle view and the assigned seat to agree.

In Chapter 3's Hitman escape, teammates can play manually. Auto Battle checks the latest turret HP and countdown before each play, saves finishing blows for cards with kill rewards, and keeps burst damage for the final barrage. In parties of three or more, the pick and upgrade advisors favor repeatable draw and area damage for these waves.

The Deck tab can open your draw, discard and exhaust piles through the game's own controls. The Effects tab shows each teammate's HP, block and status stacks. The Chapter 4 release button spends one Compute to remove a cage or fold. Closing Omega pop-ups does not spend Compute.

When the room supplies read-only snapshots, the panel dims controls that require a writable game engine, including direct stat, deck, relic and damage changes. Your settings are restored when you return to a local run. Save tools manage browser saves only.

## Language

Open **Settings → Crab-Bubble language** to follow the game’s locale or pick an independent language for the panel (`zh_CN`, `zh_TW`, `zh_HK`, `en_US`). Your choice is saved under `crab-bubble-locale` without altering the game’s own settings, while card faces, relics, and stack-dependent effect descriptions always pull live from the running game.

All four catalogs in [`src/lang/`](src/lang) share a single set of stable message IDs (for example, `ui.no_ads` for a checkbox label and `ui.app_name` for the panel title). Keep one string per key and preserve all `{placeholder}` tokens. Use `msg(key, params)` for named substitutions, `format(key, ...args)` for positional arguments, and `messages(tree)` for nested structures. The advisor matches game options using the running game’s localized text.

After editing translations, run `npm run build` followed by `npm test -- i18n` to verify catalog parity, placeholders, and localized option matchers.

## Build & Test

```bash
npm ci
npm run build
npm test
```

Set `CRAB_BUBBLE_TOWER_GAME` to a local deployed game module before running `npm test -- tower` to check the renderer and reward hooks against that build.

The build writes these files to `dist/`.
- `Crab-Bubble.js` (readable DevTools console script)
- `Crab-Bubble.min.js` (minified console script)
- `Crab-Bubble.user.js` (Tampermonkey / Violentmonkey userscript)
- `Crab-Bubble.bookmarklet.txt` (gzip self-extracting `javascript:` bookmarklet)

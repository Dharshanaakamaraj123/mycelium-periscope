/**
 * Keyboard and mouse/cursor-navigable menu system for Mycelium Periscope.
 * Screens: TITLE, LEVEL_SELECT, HOW_TO_PLAY, SETTINGS, CHAMBER_PREVIEW.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, LEVEL_COUNT } from '../config.js';
import { LEVELS, getLevelById } from '../levels/index.js';
import { AccessibilityState } from '../systems/accessibility.js';
import { createDefaultSettings, sanitizeSettings } from '../systems/saveManager.js';
import { MenuAtmosphere } from './menuAtmosphere.js';

export const MENU_SCREENS = Object.freeze({
  TITLE: 'TITLE',
  LEVEL_SELECT: 'LEVEL_SELECT',
  HOW_TO_PLAY: 'HOW_TO_PLAY',
  SETTINGS: 'SETTINGS',
  CHAMBER_PREVIEW: 'CHAMBER_PREVIEW',
});

export const TITLE_OPTIONS = Object.freeze([
  { id: 'start', label: 'Start Game', hint: 'Enter Chamber 01: The Fungal Entrance' },
  { id: 'levelSelect', label: 'Level Select', hint: 'Browse all 6 subterranean fungal chambers' },
  { id: 'howToPlay', label: 'How to Play', hint: 'Review stealth, optics & keyboard controls' },
  { id: 'settings', label: 'Settings', hint: 'Adjust audio, gameplay & accessibility options' },
]);

const CONTINUE_OPTION = Object.freeze({
  id: 'continue',
  label: 'Continue Game',
  hint: 'Resume your saved chamber progress',
});

const LEVEL_SUBTITLES = Object.freeze({
  1: 'Shallow threshold · Basic prisms & stealth',
  2: 'Chasm walkways · Beam splitters & bridges',
  3: 'Fungal maze · Dormant spore traps',
  4: 'Brass conduits · EMP pulse lockouts',
  5: 'Cathedral abyss · Multi-system synthesis',
  6: 'Radiant nexus · Three simultaneous core seals',
});

const CONTROL_ROWS = Object.freeze([
  ['WASD / Arrows / Click', 'Move scout / Navigate menus'],
  ['Shift (Hold)', 'Sneak silently & avoid spore triggers'],
  ['E / Left-Click Prism', 'Rotate reachable prism CW (90°)'],
  ['Q / Right-Click Prism', 'Rotate reachable prism CCW (90°)'],
  ['Tab / C / Right-Hold', 'Periscope Peek ahead behind cover'],
  ['X  |  F', 'Emit EMP pulse | Toggle Biolume Lantern'],
  ['Enter / Space / Click', 'Confirm or select menu option'],
  ['Esc / P', 'Pause game / Return to previous menu'],
  ['R  |  M  |  H', 'Restart | Mute audio | High-Contrast'],
]);

const SETTINGS_OPTIONS = Object.freeze([
  { key: 'masterVolume', label: 'Master Volume', type: 'slider' },
  { key: 'sfxVolume', label: 'Sound Effects Volume', type: 'slider' },
  { key: 'screenShake', label: 'Screen Shake', type: 'toggle' },
  { key: 'highContrast', label: 'High-Contrast Mode', type: 'toggle' },
  { key: 'colorblindSymbols', label: 'Colorblind Beam Symbols', type: 'toggle' },
  { key: 'reducedMotion', label: 'Reduced Motion', type: 'toggle' },
  { key: 'reset', label: 'Reset to Defaults', type: 'action' },
  { key: 'back', label: 'Back to Title', type: 'action' },
]);

const TRANSITION_DURATION = 0.22;

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export class MenuManager {
  constructor({
    saveManager = null,
    onAnnounce = null,
    onScreenChange = null,
    onEnterChamber = null,
    onSettingsChange = null,
  } = {}) {
    this.saveManager = saveManager;
    this.onAnnounce = onAnnounce;
    this.onScreenChange = typeof onScreenChange === 'function' ? onScreenChange : null;
    this.onEnterChamber = typeof onEnterChamber === 'function' ? onEnterChamber : null;
    this.onSettingsChange = typeof onSettingsChange === 'function' ? onSettingsChange : null;
    this.atmosphere = new MenuAtmosphere();

    this.currentScreen = MENU_SCREENS.TITLE;
    this.previousScreen = null;
    this.transitionProgress = 1;
    this.time = 0;

    this.selectedIndex = 0;
    this.titleIndex = 0;
    this.levelIndex = 0;
    this.settingsIndex = 0;
    this.previewIndex = 0;

    this.unlockedLevelCap = LEVEL_COUNT;
    this.previewLevelId = 1;
    this.previewResumeRun = null;
    this.resumeRun = null;

    this.statusMessage = '';
    this.statusTimer = 0;
    this.storagePersisted = true;

    this.settings = this._loadInitialSettings();
    this.accessibility = new AccessibilityState(this.settings);
    this._refreshProgress();
  }

  _loadInitialSettings() {
    if (this.saveManager && typeof this.saveManager.loadSettings === 'function') {
      const loaded = this.saveManager.loadSettings();
      this.storagePersisted = this.saveManager.storageAvailable !== false;
      return sanitizeSettings(loaded);
    }
    this.storagePersisted = false;
    return createDefaultSettings();
  }

  _persistSettings(partial) {
    const merged = sanitizeSettings({ ...this.settings, ...partial });
    this.settings = merged;
    this.accessibility.apply(merged);
    if (this.saveManager && typeof this.saveManager.saveSettings === 'function') {
      const result = this.saveManager.saveSettings(merged);
      this.storagePersisted = Boolean(result?.persisted);
    }
    if (this.onSettingsChange) {
      this.onSettingsChange({ ...this.settings });
    }
    this._refreshProgress();
  }

  setMuted(muted) {
    this._persistSettings({ muted: Boolean(muted) });
  }

  toggleSetting(key) {
    let value;
    if (key === 'screenShake') {
      value = !this.settings.screenShake;
    } else if (key === 'highContrast') {
      value = this.accessibility.toggleHighContrast();
    } else if (key === 'colorblindSymbols') {
      value = this.accessibility.toggleColorblindSymbols();
    } else if (key === 'reducedMotion') {
      value = this.accessibility.toggleReducedMotion();
    } else {
      throw new RangeError(`Unsupported toggle setting: ${String(key)}.`);
    }
    this._persistSettings({ [key]: value });
    return value;
  }

  _refreshProgress() {
    this.unlockedLevelCap = LEVEL_COUNT;
    if (!this.saveManager || typeof this.saveManager.load !== 'function') {
      this.resumeRun = null;
      return;
    }
    const data = this.saveManager.load();
    this.resumeRun = data.resumeRun ?? null;
    const titleOptions = this._getTitleOptions();
    if (this.titleIndex >= titleOptions.length) {
      this.titleIndex = 0;
    }
  }

  _getTitleOptions() {
    return this.resumeRun ? [CONTINUE_OPTION, ...TITLE_OPTIONS] : TITLE_OPTIONS;
  }

  _announce(text) {
    if (typeof this.onAnnounce === 'function' && text) {
      this.onAnnounce(text);
    }
  }

  _setStatus(message, duration = 2.6) {
    this.statusMessage = message;
    this.statusTimer = duration;
    this._announce(message);
  }

  _syncSelectedIndexForScreen(screen) {
    if (screen === MENU_SCREENS.TITLE) {
      this.selectedIndex = this.titleIndex;
    } else if (screen === MENU_SCREENS.LEVEL_SELECT) {
      this.selectedIndex = this.levelIndex;
    } else if (screen === MENU_SCREENS.SETTINGS) {
      this.selectedIndex = this.settingsIndex;
    } else if (screen === MENU_SCREENS.CHAMBER_PREVIEW) {
      this.previewIndex = 0;
      this.selectedIndex = 0;
    } else {
      this.selectedIndex = 0;
    }
  }

  _navigateTo(nextScreen) {
    if (nextScreen === this.currentScreen) {
      return;
    }
    this._refreshProgress();
    this.previousScreen = this.currentScreen;
    this.currentScreen = nextScreen;
    this.transitionProgress = 0;
    this.statusMessage = '';
    this.statusTimer = 0;
    this._syncSelectedIndexForScreen(nextScreen);
    this.announceCurrentFocus();
    if (this.onScreenChange) {
      this.onScreenChange(nextScreen, this.previousScreen);
    }
  }

  /**
   * Snaps the menu cleanly to the requested screen without crossfade or onScreenChange recursion.
   */
  syncScreen(screen) {
    if (!Object.values(MENU_SCREENS).includes(screen)) {
      return false;
    }
    this._refreshProgress();
    this.currentScreen = screen;
    this.previousScreen = null;
    this.transitionProgress = 1;
    this.statusMessage = '';
    this.statusTimer = 0;
    this._syncSelectedIndexForScreen(screen);
    this.announceCurrentFocus();
    return true;
  }

  announceCurrentFocus() {
    this._announceCurrentFocus();
  }

  _announceCurrentFocus() {
    if (this.currentScreen === MENU_SCREENS.TITLE) {
      const item = this._getTitleOptions()[this.titleIndex];
      this._announce(`Title menu. ${item.label}. ${item.hint}`);
    } else if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
      if (this.levelIndex === LEVELS.length) {
        this._announce('Level Select. Back to Title.');
      } else {
        const lvl = LEVELS[this.levelIndex];
        const status = this.isLevelUnlocked(lvl.id) ? 'Unlocked' : 'Locked';
        this._announce(`Level Select. Chamber ${lvl.id}: ${lvl.name}. ${status}.`);
      }
    } else if (this.currentScreen === MENU_SCREENS.HOW_TO_PLAY) {
      this._announce('How to Play. Keyboard controls and stealth briefing. Press Enter or Escape to go back.');
    } else if (this.currentScreen === MENU_SCREENS.SETTINGS) {
      const option = SETTINGS_OPTIONS[this.settingsIndex];
      let value = '';
      if (option.type === 'slider') {
        value = `${Math.round(this.settings[option.key] * 100)} percent`;
      } else if (option.type === 'toggle') {
        value = this.settings[option.key] ? 'On' : 'Off';
        if (option.key === 'screenShake' && this.settings.reducedMotion) {
          value += ', suppressed by Reduced Motion';
        }
      }
      this._announce(`Settings. ${option.label}${value ? `. ${value}` : ''}.`);
    } else if (this.currentScreen === MENU_SCREENS.CHAMBER_PREVIEW) {
      const lvl = getLevelById(this.previewLevelId) ?? LEVELS[0];
      const action = this.previewIndex === 0
        ? this.previewResumeRun
          ? 'Press Enter to continue the saved run.'
          : 'Press Enter to enter the chamber.'
        : 'Press Enter or Escape to return to the menu.';
      this._announce(`Chamber ${lvl.id}: ${lvl.name} briefing. ${action}`);
    }
  }

  isLevelUnlocked(levelId) {
    return Boolean(getLevelById(levelId));
  }

  getActiveOptionsCount() {
    if (this.currentScreen === MENU_SCREENS.TITLE) {
      return this._getTitleOptions().length;
    }
    if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
      return LEVELS.length + 1; // 6 levels + Back to Title
    }
    if (this.currentScreen === MENU_SCREENS.SETTINGS) {
      return SETTINGS_OPTIONS.length;
    }
    return 1;
  }

  handlePointer(event) {
    if (!event || !Number.isFinite(event.x) || !Number.isFinite(event.y)) {
      return { handled: false, cursor: 'default' };
    }

    const px = event.x;
    const py = event.y;
    const isClick = event.type === 'down' && event.button === 0;
    const cx = CANVAS_WIDTH / 2;
    const inRect = (x, y, w, h) => px >= x && px <= x + w && py >= y && py <= y + h;

    if (this.currentScreen === MENU_SCREENS.TITLE) {
      const options = this._getTitleOptions();
      const compact = options.length > TITLE_OPTIONS.length;
      const startY = compact ? 254 : 278;
      const rowH = compact ? 45 : 52;
      const boxW = 340;
      const boxH = compact ? 38 : 42;
      const x = cx - boxW / 2;

      for (let i = 0; i < options.length; i += 1) {
        const y = startY + i * rowH;
        if (inRect(x, y, boxW, boxH)) {
          if (this.titleIndex !== i) {
            this.titleIndex = i;
            this.selectedIndex = i;
            this._announceCurrentFocus();
          }
          if (isClick) {
            this._handleTitleInput({ isUp: false, isDown: false, isConfirm: true });
          }
          return { handled: true, cursor: 'pointer' };
        }
      }
      return { handled: false, cursor: 'default' };
    }

    if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
      const cols = 2;
      const cardW = 396;
      const cardH = 92;
      const gapX = 24;
      const gapY = 16;
      const startX = cx - (cols * cardW + gapX) / 2;
      const startY = 112;

      for (let idx = 0; idx < LEVELS.length; idx += 1) {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = startX + col * (cardW + gapX);
        const y = startY + row * (cardH + gapY);
        if (inRect(x, y, cardW, cardH)) {
          if (this.levelIndex !== idx) {
            this.levelIndex = idx;
            this.selectedIndex = idx;
            this._announceCurrentFocus();
          }
          if (isClick) {
            this._handleLevelSelectInput({
              isUp: false,
              isDown: false,
              isLeft: false,
              isRight: false,
              isConfirm: true,
              isBack: false,
            });
          }
          return { handled: true, cursor: 'pointer' };
        }
      }

      if (inRect(cx - 120, 442, 240, 38)) {
        if (this.levelIndex !== LEVELS.length) {
          this.levelIndex = LEVELS.length;
          this.selectedIndex = LEVELS.length;
          this._announceCurrentFocus();
        }
        if (isClick) {
          this._navigateTo(MENU_SCREENS.TITLE);
        }
        return { handled: true, cursor: 'pointer' };
      }
      return { handled: false, cursor: 'default' };
    }

    if (this.currentScreen === MENU_SCREENS.HOW_TO_PLAY) {
      if (inRect(cx - 120, 448, 240, 38)) {
        if (isClick) {
          this._navigateTo(MENU_SCREENS.TITLE);
        }
        return { handled: true, cursor: 'pointer' };
      }
      return { handled: false, cursor: 'default' };
    }

    if (this.currentScreen === MENU_SCREENS.SETTINGS) {
      const boxW = 600;
      const boxX = cx - boxW / 2;
      const startY = 108;
      const rowH = 44;
      const rowHgt = 36;

      for (let i = 0; i < SETTINGS_OPTIONS.length; i += 1) {
        const y = startY + i * rowH;
        if (inRect(boxX, y, boxW, rowHgt)) {
          if (this.settingsIndex !== i) {
            this.settingsIndex = i;
            this.selectedIndex = i;
            this._announceCurrentFocus();
          }
          const option = SETTINGS_OPTIONS[i];
          if (isClick) {
            if (option.type === 'slider') {
              const barX = boxX + 330;
              const barW = 172;
              if (px >= barX - 8 && px <= barX + barW + 8) {
                const ratio = Math.max(0, Math.min(1, (px - barX) / barW));
                const snapped = Math.round(ratio * 20) / 20;
                this._persistSettings({ [option.key]: snapped });
                this._announceCurrentFocus();
              } else {
                const step = px >= boxX + boxW * 0.5 ? 0.1 : -0.1;
                this._persistSettings({ [option.key]: this.settings[option.key] + step });
                this._announceCurrentFocus();
              }
            } else {
              this._handleSettingsInput({
                isUp: false,
                isDown: false,
                isLeft: false,
                isRight: false,
                isConfirm: true,
                isBack: false,
              });
            }
          }
          return { handled: true, cursor: 'pointer' };
        }
      }
      return { handled: false, cursor: 'default' };
    }

    if (this.currentScreen === MENU_SCREENS.CHAMBER_PREVIEW) {
      if (this.onEnterChamber) {
        if (inRect(cx - 135 - 120, 422, 240, 40)) {
          if (this.previewIndex !== 0) {
            this.previewIndex = 0;
            this.selectedIndex = 0;
            this._announceCurrentFocus();
          }
          if (isClick) {
            this.onEnterChamber(this.previewLevelId, this.previewResumeRun);
          }
          return { handled: true, cursor: 'pointer' };
        }
        if (inRect(cx + 135 - 120, 422, 240, 40)) {
          if (this.previewIndex !== 1) {
            this.previewIndex = 1;
            this.selectedIndex = 1;
            this._announceCurrentFocus();
          }
          if (isClick) {
            const returnTarget =
              this.previousScreen === MENU_SCREENS.LEVEL_SELECT
                ? MENU_SCREENS.LEVEL_SELECT
                : MENU_SCREENS.TITLE;
            this.previewResumeRun = null;
            this._navigateTo(returnTarget);
          }
          return { handled: true, cursor: 'pointer' };
        }
      } else if (inRect(cx - 125, 422, 250, 40)) {
        if (isClick) {
          const returnTarget =
            this.previousScreen === MENU_SCREENS.LEVEL_SELECT
              ? MENU_SCREENS.LEVEL_SELECT
              : MENU_SCREENS.TITLE;
          this.previewResumeRun = null;
          this._navigateTo(returnTarget);
        }
        return { handled: true, cursor: 'pointer' };
      }
      return { handled: false, cursor: 'default' };
    }

    return { handled: false, cursor: 'default' };
  }

  /**
   * Handles a KeyboardEvent from window/canvas listeners, preventing browser scroll and Tab focus loss.
   */
  handleKeyDown(event) {
    if (event.code === 'Tab') {
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      return false;
    }
    const handled = this.handleKeyCode(event.code);
    if (handled && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    return handled;
  }

  /**
   * Pure keyboard-code router so menu navigation can be tested without DOM events.
   */
  handleKeyCode(code) {
    const isUp = code === 'ArrowUp' || code === 'KeyW';
    const isDown = code === 'ArrowDown' || code === 'KeyS';
    const isLeft = code === 'ArrowLeft' || code === 'KeyA';
    const isRight = code === 'ArrowRight' || code === 'KeyD';
    const isConfirm = code === 'Enter' || code === 'Space';
    const isBack = code === 'Escape' || code === 'Backspace' || code === 'KeyP';

    if (!isUp && !isDown && !isLeft && !isRight && !isConfirm && !isBack) {
      return false;
    }

    if (this.currentScreen === MENU_SCREENS.TITLE) {
      return this._handleTitleInput({ isUp, isDown, isConfirm });
    }
    if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
      return this._handleLevelSelectInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack });
    }
    if (this.currentScreen === MENU_SCREENS.HOW_TO_PLAY) {
      if (isConfirm || isBack) {
        this._navigateTo(MENU_SCREENS.TITLE);
      }
      return true;
    }
    if (this.currentScreen === MENU_SCREENS.SETTINGS) {
      return this._handleSettingsInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack });
    }
    if (this.currentScreen === MENU_SCREENS.CHAMBER_PREVIEW) {
      if (isBack) {
        const returnTarget =
          this.previousScreen === MENU_SCREENS.LEVEL_SELECT
            ? MENU_SCREENS.LEVEL_SELECT
            : MENU_SCREENS.TITLE;
        this.previewResumeRun = null;
        this._navigateTo(returnTarget);
        return true;
      }
      if (this.onEnterChamber && (isUp || isDown || isLeft || isRight)) {
        this.previewIndex = this.previewIndex === 0 ? 1 : 0;
        this.selectedIndex = this.previewIndex;
        const label = this.previewIndex === 0
          ? this.previewResumeRun
            ? 'Continue Saved Run'
            : 'Enter Chamber'
          : 'Return to Menu';
        this._announce(`Chamber briefing. ${label}.`);
        return true;
      }
      if (isConfirm) {
        if (this.onEnterChamber && this.previewIndex === 0) {
          this.onEnterChamber(this.previewLevelId, this.previewResumeRun);
          return true;
        }
        const returnTarget =
          this.previousScreen === MENU_SCREENS.LEVEL_SELECT
            ? MENU_SCREENS.LEVEL_SELECT
            : MENU_SCREENS.TITLE;
        this.previewResumeRun = null;
        this._navigateTo(returnTarget);
      }
      return true;
    }
    return false;
  }

  _handleTitleInput({ isUp, isDown, isConfirm }) {
    const options = this._getTitleOptions();
    const count = options.length;
    if (isUp) {
      this.titleIndex = (this.titleIndex - 1 + count) % count;
      this.selectedIndex = this.titleIndex;
      this._announceCurrentFocus();
      return true;
    }
    if (isDown) {
      this.titleIndex = (this.titleIndex + 1) % count;
      this.selectedIndex = this.titleIndex;
      this._announceCurrentFocus();
      return true;
    }
    if (isConfirm) {
      const choice = options[this.titleIndex].id;
      if (choice === 'continue') {
        this.previewResumeRun = this.resumeRun;
        this.previewLevelId = this.resumeRun.levelId;
        this._navigateTo(MENU_SCREENS.CHAMBER_PREVIEW);
      } else if (choice === 'start') {
        this.previewResumeRun = null;
        this.previewLevelId = 1;
        this._navigateTo(MENU_SCREENS.CHAMBER_PREVIEW);
      } else if (choice === 'levelSelect') {
        this._navigateTo(MENU_SCREENS.LEVEL_SELECT);
      } else if (choice === 'howToPlay') {
        this._navigateTo(MENU_SCREENS.HOW_TO_PLAY);
      } else if (choice === 'settings') {
        this._navigateTo(MENU_SCREENS.SETTINGS);
      }
      return true;
    }
    return false;
  }

  _handleLevelSelectInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack }) {
    const backIdx = LEVELS.length; // 6
    if (isBack) {
      this._navigateTo(MENU_SCREENS.TITLE);
      return true;
    }

    if (isLeft || isRight) {
      if (this.levelIndex < backIdx) {
        this.levelIndex = this.levelIndex % 2 === 0 ? this.levelIndex + 1 : this.levelIndex - 1;
        this.selectedIndex = this.levelIndex;
        this._announceCurrentFocus();
      }
      return true;
    }

    if (isUp) {
      if (this.levelIndex === backIdx) {
        this.levelIndex = 4;
      } else if (this.levelIndex <= 1) {
        this.levelIndex = backIdx;
      } else {
        this.levelIndex -= 2;
      }
      this.selectedIndex = this.levelIndex;
      this._announceCurrentFocus();
      return true;
    }

    if (isDown) {
      if (this.levelIndex === backIdx) {
        this.levelIndex = 0;
      } else if (this.levelIndex >= 4) {
        this.levelIndex = backIdx;
      } else {
        this.levelIndex += 2;
      }
      this.selectedIndex = this.levelIndex;
      this._announceCurrentFocus();
      return true;
    }

    if (isConfirm) {
      if (this.levelIndex === backIdx) {
        this._navigateTo(MENU_SCREENS.TITLE);
        return true;
      }
      const lvl = LEVELS[this.levelIndex];
      if (this.isLevelUnlocked(lvl.id)) {
        this.previewResumeRun = null;
        this.previewLevelId = lvl.id;
        this._navigateTo(MENU_SCREENS.CHAMBER_PREVIEW);
      } else {
        this._setStatus(`Chamber 0${lvl.id} (${lvl.name}) is locked — complete prior chambers to unlock.`);
      }
      return true;
    }

    return false;
  }

  _handleSettingsInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack }) {
    const count = SETTINGS_OPTIONS.length;
    if (isBack) {
      this._navigateTo(MENU_SCREENS.TITLE);
      return true;
    }
    if (isUp) {
      this.settingsIndex = (this.settingsIndex - 1 + count) % count;
      this.selectedIndex = this.settingsIndex;
      this._announceCurrentFocus();
      return true;
    }
    if (isDown) {
      this.settingsIndex = (this.settingsIndex + 1) % count;
      this.selectedIndex = this.settingsIndex;
      this._announceCurrentFocus();
      return true;
    }

    const option = SETTINGS_OPTIONS[this.settingsIndex];
    if (option.type === 'slider' && (isLeft || isRight)) {
      const delta = isRight ? 0.1 : -0.1;
      this._persistSettings({ [option.key]: this.settings[option.key] + delta });
      this._announceCurrentFocus();
      return true;
    }
    if (option.type === 'toggle' && (isLeft || isRight || isConfirm)) {
      this.toggleSetting(option.key);
      this._announceCurrentFocus();
      return true;
    }
    if (option.key === 'reset' && isConfirm) {
      this._persistSettings(createDefaultSettings());
      this._setStatus('Settings restored to defaults.');
      return true;
    }
    if (option.key === 'back' && isConfirm) {
      this._navigateTo(MENU_SCREENS.TITLE);
      return true;
    }
    return true;
  }

  update(dt) {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const reducedMotion = this.accessibility.reducedMotion;
    if (!reducedMotion) {
      this.time += safeDt;
    }
    this.atmosphere.update(safeDt, reducedMotion);

    if (reducedMotion) {
      this.transitionProgress = 1;
      this.previousScreen = null;
    } else if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(1, this.transitionProgress + safeDt / TRANSITION_DURATION);
    }

    if (this.statusTimer > 0) {
      this.statusTimer = Math.max(0, this.statusTimer - safeDt);
      if (this.statusTimer === 0) {
        this.statusMessage = '';
      }
    }
  }

  render(ctx) {
    this.atmosphere.render(ctx);

    const eased = easeOutCubic(this.transitionProgress);
    if (this.previousScreen && eased < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - eased;
      ctx.translate(0, -10 * eased);
      this._renderScreen(ctx, this.previousScreen);
      ctx.restore();
    }

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.translate(0, Math.round(12 * (1 - eased)));
    this._renderScreen(ctx, this.currentScreen);
    ctx.restore();
  }

  _renderScreen(ctx, screen) {
    if (screen === MENU_SCREENS.TITLE) {
      this._renderTitleScreen(ctx);
    } else if (screen === MENU_SCREENS.LEVEL_SELECT) {
      this._renderLevelSelectScreen(ctx);
    } else if (screen === MENU_SCREENS.HOW_TO_PLAY) {
      this._renderHowToPlayScreen(ctx);
    } else if (screen === MENU_SCREENS.SETTINGS) {
      this._renderSettingsScreen(ctx);
    } else if (screen === MENU_SCREENS.CHAMBER_PREVIEW) {
      this._renderChamberPreviewScreen(ctx);
    }
  }

  _renderTitleScreen(ctx) {
    const cx = CANVAS_WIDTH / 2;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.4);
    const options = this._getTitleOptions();

    // Periscope crest icon
    ctx.save();
    ctx.translate(cx, 122);
    ctx.strokeStyle = '#3be8d0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `rgba(59, 232, 208, ${(0.18 + pulse * 0.14).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#f5b642';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-30, 0);
    ctx.lineTo(-16, 0);
    ctx.moveTo(16, 0);
    ctx.lineTo(30, 0);
    ctx.moveTo(0, -30);
    ctx.lineTo(0, -16);
    ctx.moveTo(0, 16);
    ctx.lineTo(0, 30);
    ctx.stroke();
    ctx.restore();

    // Main title (crisp vector text with no blur shadow)
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eefcf9';
    ctx.font = '700 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('MYCELIUM PERISCOPE', cx, 202);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#a8c2d4';
    ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SUBTERRANEAN STEALTH & OPTICAL PUZZLE ADVENTURE', cx, 230);

    // Menu options
    const compact = options.length > TITLE_OPTIONS.length;
    const startY = compact ? 254 : 278;
    const rowH = compact ? 45 : 52;
    const boxW = 340;
    const boxH = compact ? 38 : 42;

    options.forEach((opt, idx) => {
      const y = startY + idx * rowH;
      const isSelected = idx === this.titleIndex;
      const x = cx - boxW / 2;

      ctx.save();
      drawRoundedRect(ctx, x, y, boxW, boxH, 7);
      if (isSelected) {
        ctx.fillStyle = `rgba(20, 48, 58, ${(0.82 + pulse * 0.12).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = '#3be8d0';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(11, 18, 28, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(42, 66, 86, 0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.font = isSelected
        ? '600 18px "Segoe UI", system-ui, sans-serif'
        : '500 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isSelected ? '#e8fffb' : '#9fb4c7';
      const labelText = isSelected ? `›  ${opt.label}  ‹` : opt.label;
      ctx.fillText(labelText, cx, y + 27);
      ctx.restore();
    });

    // Selected option description + keyboard bar
    const activeOpt = options[this.titleIndex];
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3be8d0';
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(activeOpt.hint, cx, compact ? 490 : 506);

    this._renderFooterHint(ctx, '[W/S or ↑/↓] Navigate   •   [Enter / Space / Click] Select   •   Keyboard & Mouse');
  }

  _renderLevelSelectScreen(ctx) {
    const cx = CANVAS_WIDTH / 2;
    this._renderHeader(ctx, 'SELECT CHAMBER', 'All Six Subterranean Chambers Unlocked');

    const cols = 2;
    const cardW = 396;
    const cardH = 92;
    const gapX = 24;
    const gapY = 16;
    const startX = cx - (cols * cardW + gapX) / 2;
    const startY = 112;

    LEVELS.forEach((lvl, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const isSelected = this.levelIndex === idx;
      const unlocked = this.isLevelUnlocked(lvl.id);
      const accent = lvl.palette?.accentGlow ?? '#3be8d0';

      ctx.save();
      drawRoundedRect(ctx, x, y, cardW, cardH, 8);
      ctx.fillStyle = isSelected
        ? 'rgba(18, 36, 48, 0.92)'
        : unlocked
          ? 'rgba(11, 19, 30, 0.82)'
          : 'rgba(9, 13, 21, 0.72)';
      ctx.fill();

      ctx.strokeStyle = isSelected ? '#3be8d0' : unlocked ? 'rgba(62, 128, 136, 0.7)' : 'rgba(42, 54, 72, 0.75)';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.stroke();

      // Left accent bar
      ctx.fillStyle = unlocked ? accent : '#3a4759';
      ctx.fillRect(x + 1, y + 10, 4, cardH - 20);

      // Chamber number + name
      ctx.textAlign = 'left';
      ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isSelected ? '#eefbf8' : unlocked ? '#d6e6f2' : '#7a8a9e';
      ctx.fillText(`0${lvl.id} · ${lvl.name}`, x + 18, y + 34);

      // Theme subtitle
      ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#b4c9d8';
      ctx.fillText(LEVEL_SUBTITLES[lvl.id] ?? '', x + 18, y + 58);

      // Time limit + Unlocked badge
      const timeSec = Math.max(60, Math.round(lvl.timeLimitSec ?? 180));
      const mins = Math.floor(timeSec / 60);
      const secs = String(timeSec % 60).padStart(2, '0');
      const badgeText = `TIME ${mins}:${secs}`;
      const badgeW = 90;
      const badgeX = x + cardW - badgeW - 14;
      const badgeY = y + 16;
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, 22, 4);
      ctx.fillStyle = 'rgba(59, 232, 208, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(59, 232, 208, 0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#8efbf0';
      ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + 15);
      ctx.restore();
    });

    // Back button
    const backY = 442;
    this._renderButton(ctx, cx, backY, 240, 38, 'Back to Title', this.levelIndex === LEVELS.length);

    if (this.statusMessage) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f5b642';
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(this.statusMessage, cx, 506);
    }

    this._renderFooterHint(ctx, '[WASD / Arrows / Mouse] Select Chamber   •   [Enter / Space / Click] Confirm   •   [Esc] Back');
  }

  _renderHowToPlayScreen(ctx) {
    const cx = CANVAS_WIDTH / 2;
    this._renderHeader(ctx, 'HOW TO PLAY', 'Field Manual, Keyboard & Mouse Controls');

    // Left panel: Objectives & Mechanics
    const leftX = 56;
    const panelY = 112;
    const leftW = 390;
    const panelH = 314;

    ctx.save();
    drawRoundedRect(ctx, leftX, panelY, leftW, panelH, 8);
    ctx.fillStyle = 'rgba(10, 17, 27, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#3be8d0';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('CORE MISSION & HAZARDS', leftX + 20, panelY + 32);

    const bullets = [
      ['1. Scout Ahead', 'Hold Tab/C or Right-Click to peek ahead cleanly.'],
      ['2. Manage Light', 'Toggle F or HUD Lantern pill: Dim hides, Bright reveals.'],
      ['3. Align Prisms', 'Press Q/E or Left/Right-Click reachable prisms (90°).'],
      ['4. Awaken Bridges', 'Energized Receptors grow Hidden Hyphae Bridges.'],
      ['5. Evade Sentries', 'Stay out of vision cones; pillars block line of sight.'],
      ['6. Survive & Beat Timer', 'Time EMP locks, sneak past spores, beat the chamber clock.'],
    ];

    let by = panelY + 64;
    for (const [head, body] of bullets) {
      ctx.fillStyle = '#eafaf7';
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(head, leftX + 20, by);
      ctx.fillStyle = '#b4c9d8';
      ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(body, leftX + 20, by + 17);
      by += 42;
    }
    ctx.restore();

    // Right panel: Controls
    const rightX = 468;
    const rightW = 436;

    ctx.save();
    drawRoundedRect(ctx, rightX, panelY, rightW, panelH, 8);
    ctx.fillStyle = 'rgba(10, 17, 27, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#3be8d0';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('KEYBOARD & MOUSE CONTROLS', rightX + 20, panelY + 32);

    let ry = panelY + 62;
    for (const [keys, desc] of CONTROL_ROWS) {
      ctx.fillStyle = '#ffc759';
      ctx.font = '600 12px "Consolas", "Courier New", monospace';
      ctx.fillText(keys, rightX + 20, ry);

      ctx.fillStyle = '#dbe8f2';
      ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(desc, rightX + 188, ry);
      ry += 28;
    }
    ctx.restore();

    this._renderButton(ctx, cx, 448, 240, 38, 'Back to Title', true);
    this._renderFooterHint(ctx, '[Enter / Space / Esc / Click Back] Return to Title');
  }

  _renderSettingsScreen(ctx) {
    const cx = CANVAS_WIDTH / 2;
    this._renderHeader(ctx, 'SETTINGS', 'Audio, Gameplay & Accessibility Preferences');

    const boxW = 600;
    const boxX = cx - boxW / 2;
    const startY = 108;
    const rowH = 44;
    const rowHgt = 36;

    SETTINGS_OPTIONS.forEach((option, idx) => {
      const y = startY + idx * rowH;
      const isSelected = idx === this.settingsIndex;
      const value = option.type === 'slider' || option.type === 'toggle'
        ? this.settings[option.key]
        : undefined;

      ctx.save();
      drawRoundedRect(ctx, boxX, y, boxW, rowHgt, 7);
      ctx.fillStyle = isSelected ? 'rgba(20, 46, 56, 0.88)' : 'rgba(11, 18, 28, 0.78)';
      ctx.fill();
      ctx.strokeStyle = isSelected
        ? this.settings.highContrast ? '#ffffff' : '#3be8d0'
        : 'rgba(62, 88, 108, 0.8)';
      ctx.lineWidth = isSelected ? 1.8 : 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = isSelected
        ? '600 15px "Segoe UI", system-ui, sans-serif'
        : '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isSelected ? '#eefcf9' : '#c1d0dd';
      ctx.fillText(isSelected ? `› ${option.label}` : option.label, boxX + 20, y + 23);

      if (option.type === 'slider') {
        const barX = boxX + 330;
        const barY = y + 13;
        const barW = 172;
        const barH = 10;

        drawRoundedRect(ctx, barX, barY, barW, barH, 4);
        ctx.fillStyle = '#09111b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(72, 108, 132, 0.7)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const fillW = Math.round(barW * value);
        if (fillW > 0) {
          drawRoundedRect(ctx, barX, barY, fillW, barH, 4);
          ctx.fillStyle = isSelected ? '#3be8d0' : '#37b7a8';
          ctx.fill();
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = isSelected ? '#3be8d0' : '#b8cbd9';
        ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(`${Math.round(value * 100)}%`, boxX + boxW - 20, y + 23);
      } else if (option.type === 'toggle') {
        const stateText = value ? 'ON' : 'OFF';
        const suppressed = option.key === 'screenShake' && this.settings.reducedMotion;
        ctx.textAlign = 'right';
        ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = value ? '#69f0dc' : '#ffd178';
        ctx.fillText(
          suppressed ? `${stateText} · REDUCED MOTION OVERRIDE` : `[ ${stateText} ]`,
          boxX + boxW - 20,
          y + 23
        );
      }
      ctx.restore();
    });

    const storageNote = this.statusMessage
      ? this.statusMessage
      : this.storagePersisted
        ? 'Preferences saved automatically to local browser storage.'
        : 'Storage restricted — preferences active for this session.';
    ctx.textAlign = 'center';
    ctx.fillStyle = this.statusMessage ? '#8efbf0' : '#b8cedd';
    ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(storageNote, cx, 480, 900);

    this._renderFooterHint(
      ctx,
      '[↑/↓ or Hover] Select   •   [←/→ or Click Bar] Adjust   •   [Enter / Click] Toggle   •   [Esc] Back'
    );
  }

  _renderChamberPreviewScreen(ctx) {
    const cx = CANVAS_WIDTH / 2;
    const lvl = getLevelById(this.previewLevelId) ?? LEVELS[0];
    this._renderHeader(
      ctx,
      `CHAMBER 0${lvl.id}: ${lvl.name.toUpperCase()}`,
      this.previewResumeRun ? 'Saved Run Ready' : 'Chamber Briefing Ready'
    );

    const cardW = 620;
    const cardH = 230;
    const x = cx - cardW / 2;
    const y = 148;

    ctx.save();
    drawRoundedRect(ctx, x, y, cardW, cardH, 10);
    ctx.fillStyle = 'rgba(11, 19, 30, 0.88)';
    ctx.fill();
    ctx.strokeStyle = lvl.palette?.accentGlow ?? '#3be8d0';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#e5f7f3';
    ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(lvl.name, cx, y + 48);

    ctx.fillStyle = '#9bb6c9';
    ctx.font = '400 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(LEVEL_SUBTITLES[lvl.id] ?? '', cx, y + 82);

    ctx.fillStyle = '#3be8d0';
    ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      lvl.status === 'playable'
        ? 'Chamber Ready — Redirect optical beams, awaken hyphae bridges, and unseal the Exit Portal.'
        : 'Chamber layout unlocks in a later development phase.',
      cx,
      y + 134
    );

    ctx.fillStyle = '#b9cfe0';
    ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Move with WASD/Arrows or Click Ground · Rotate prisms (Q/E or Click) · Beat timer.', cx, y + 164);

    const timeSec = Math.max(60, Math.round(lvl.timeLimitSec ?? 180));
    const mins = Math.floor(timeSec / 60);
    const secs = String(timeSec % 60).padStart(2, '0');
    ctx.fillStyle = '#ffd178';
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`Chamber Time Limit: ${mins}:${secs}`, cx, y + 194);
    ctx.restore();

    if (this.onEnterChamber) {
      this._renderButton(
        ctx,
        cx - 135,
        422,
        240,
        40,
        this.previewResumeRun ? 'Continue Run' : 'Enter Chamber',
        this.previewIndex === 0
      );
      this._renderButton(ctx, cx + 135, 422, 240, 40, 'Return to Menu', this.previewIndex === 1);
      this._renderFooterHint(ctx, '[←/→ or Hover] Choose   •   [Enter / Space / Click] Confirm   •   [Esc] Back');
    } else {
      this._renderButton(ctx, cx, 422, 250, 40, 'Return to Menu', true);
      this._renderFooterHint(ctx, '[Enter / Space / Esc] Return');
    }
  }

  _renderHeader(ctx, title, subtitle) {
    const cx = CANVAS_WIDTH / 2;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eefcf9';
    ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, cx, 58);

    ctx.fillStyle = '#b9cfe0';
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(subtitle, cx, 82);

    ctx.strokeStyle = 'rgba(59, 232, 208, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 210, 94);
    ctx.lineTo(cx + 210, 94);
    ctx.stroke();
    ctx.restore();
  }

  _renderButton(ctx, cx, y, w, h, label, isSelected) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    drawRoundedRect(ctx, cx - w / 2, y, w, h, 7);
    ctx.fillStyle = isSelected ? 'rgba(20, 48, 58, 0.94)' : 'rgba(11, 18, 28, 0.84)';
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#3be8d0' : 'rgba(62, 92, 114, 0.8)';
    ctx.lineWidth = isSelected ? 1.8 : 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isSelected ? '#eefcf9' : '#c2d5e4';
    ctx.fillText(isSelected ? `›  ${label}  ‹` : label, cx, Math.round(y + h / 2 + 5));
    ctx.restore();
  }

  _renderFooterHint(ctx, text) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(7, 11, 18, 0.92)';
    ctx.fillRect(0, CANVAS_HEIGHT - 34, CANVAS_WIDTH, 34);
    ctx.strokeStyle = 'rgba(52, 86, 108, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, CANVAS_HEIGHT - 34);
    ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT - 34);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = this.settings.highContrast ? '#ffffff' : '#d2e2ee';
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(text, CANVAS_WIDTH / 2, CANVAS_HEIGHT - 12);
    ctx.restore();
  }
}

/**
 * Runtime accessibility preferences mirrored from the versioned save settings.
 */

export class AccessibilityState {
  constructor(settings = {}) {
    this.apply(settings);
  }

  apply(settings = {}) {
    this.highContrast = settings.highContrast === true;
    this.colorblindSymbols = settings.colorblindSymbols !== false;
    this.reducedMotion = settings.reducedMotion === true;
    return this;
  }

  toggleHighContrast() {
    this.highContrast = !this.highContrast;
    return this.highContrast;
  }

  toggleColorblindSymbols() {
    this.colorblindSymbols = !this.colorblindSymbols;
    return this.colorblindSymbols;
  }

  toggleReducedMotion() {
    this.reducedMotion = !this.reducedMotion;
    return this.reducedMotion;
  }
}

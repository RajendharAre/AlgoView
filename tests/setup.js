import '@testing-library/jest-dom/vitest'

// jsdom does not implement scrolling; chat auto-scroll calls it on mount.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}

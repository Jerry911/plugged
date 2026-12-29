// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// Small choices about the screen (a panel that is folded away, side by side or not) that this browser remembers. When it keeps nothing (a
// private window, storage full) they last as long as the page.
export const readSetting = (key, fallback) => {
    try {
        return localStorage.getItem(key) ?? fallback
    } catch {
        return fallback
    }
}
export const writeSetting = (key, value) => {
    try {
        localStorage.setItem(key, String(value))
    } catch {
        // private mode or storage full: it is only not remembered
    }
}

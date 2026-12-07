// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
// The version of Plugged: the <version> in backend/pom.xml, built in by vite.config.js. Shown next to the name on the sign-in and Info pages,
// and written in every exported project file (`plugged.version`), so a file says which Plugged made it.
/* global __PLUGGED_VERSION__ */
export const PLUGGED_VERSION = typeof __PLUGGED_VERSION__ === 'string' ? __PLUGGED_VERSION__ : 'dev'

/** The numbers of a version ('1.10.2' -> [1, 10, 2]); null for anything else ('dev', missing). */
const numbersOf = (version) => (typeof version === 'string' && /^\d+(\.\d+)*$/.test(version.trim()) ? version.trim().split('.').map(Number) : null)

/** Is version `a` newer than version `b`? (1.10.0 is newer than 1.9.3; 'dev' or a missing version is never newer, nor older.) */
export const isNewerVersion = (a, b) => {
    const left = numbersOf(a),
        right = numbersOf(b)
    if (!left || !right) return false
    for (let index = 0; index < Math.max(left.length, right.length); index++) {
        const difference = (left[index] || 0) - (right[index] || 0)
        if (difference) return difference > 0
    }
    return false
}

/** What an exported project file says about the Plugged that made it. */
export const exportStamp = (now = new Date()) => ({version: PLUGGED_VERSION, exported: now.toISOString()})

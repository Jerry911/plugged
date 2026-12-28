// SPDX-License-Identifier: AGPL-3.0-only
// Every theme is readable: the colours that are used on each other have a contrast of at least 4.5 (WCAG AA for text).
import {readFileSync} from 'node:fs'

const css = readFileSync('src/styles/theme.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
    variables = (selector) => Object.fromEntries([...css.matchAll(new RegExp(selector.replace(/[[\]"]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g'))].flatMap(([, body]) => [...body.matchAll(/(--[\w-]+):\s*([^;}]+)/g)].map(([, name, value]) => [name, value.trim()]))),
    standard = variables(':root')
const THEMES = {marine: standard, werkbank: {...standard, ...variables('[data-theme="werkbank"]')}, helder: {...standard, ...variables('[data-theme="helder"]')}}
const rgb = (theme, name) => {
    const value = theme[name],
        hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1]
    if (value?.startsWith('var(')) return rgb(theme, value.slice(4, -1))
    if (!hex) throw new Error(name + ' is no plain colour: ' + value)
    return (hex.length === 3 ? [...hex].map((digit) => digit + digit) : hex.match(/../g)).map((part) => parseInt(part, 16) / 255)
}
const luminance = (colour) => colour.map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0)
const contrast = (theme, text, background) => {
    const [a, b] = [luminance(rgb(theme, text)), luminance(rgb(theme, background))].sort((x, y) => y - x)
    return (a + 0.05) / (b + 0.05)
}

test.each(Object.keys(THEMES))('%s', (name) => {
    const theme = THEMES[name],
        pairs = [
            ['--text', '--bg'],
            ['--text', '--surface'],
            ['--text', '--select'],
            ['--text-2', '--surface'],
            ['--muted', '--surface'],
            ['--muted', '--bg'],
            ['--head', '--surface'],
            ['--link', '--surface'],
            ['--on-primary', '--primary'],
            ['--btn-text', '--btn-bg'],
            ['--top-text', '--top-bg'],
            ['--top-on-text', '--top-on-bg'],
            ['--tested', '--tested-bg'],
            ['--assumed', '--assumed-bg'],
            ['--unknown', '--unknown-bg'],
            ['--danger', '--danger-bg'],
            ['--warn', '--warn-bg'],
        ],
        poor = pairs.map(([text, background]) => [text, background, Math.round(contrast(theme, text, background) * 10) / 10]).filter(([, , ratio]) => ratio < 4.5)
    expect(poor).toEqual([])
})

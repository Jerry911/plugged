// SPDX-License-Identifier: AGPL-3.0-only
// Everything that still has to happen before the inspection, as a list of jobs somebody without training can do: what to look up in the house,
// what to put right in the board, what to fill in here, and what is best left until the end. Built from the issues of Controleer, the tests of
// the circuits and the notes; the same remark about many circuits of a board is one job. The texts are in the translations (work.*). Pure.
import {openNotes, withoutGoneChecks} from './checks.js'
import {ROW_FILTERS, testProgress} from './circuitRows.js'
import {differentialRows} from './cables.js'
import {isDifferentialProtection} from './boardLayout.js'
import {findNode} from './tree.js'
import {openQuestions, unplacedNodes} from './project.js'
import {planPoints, UNKNOWN, WITHOUT_CIRCUIT} from './planView.js'
import {REQUIRED_FOOTER_FIELDS, RULE_CATALOG} from './rules.js'

/** The groups, in the order they are shown; `tips` asks for nothing. */
export const WORK_GROUPS = ['look', 'fix', 'fill', 'last', 'tips']

// the rules that are one job of their own (below): that job is there when Controleer says so (a rule can be switched off), and its issues are not
// listed as well. When the job finds nothing to do the issue is told in the words of Controleer after all: nothing is hidden.
const JOB_RULES = {
    cables: ['kring.specs', 'docs.cableType', 'docs.conductors', 'docs.placement'],
    differentials: ['docs.diffType', 'diff.sens'],
    letters: ['docs.letter'],
    footer: ['footer'],
    unplaced: ['plan.unplaced'],
}
// one job per board, whatever the number of circuits
const PER_BOARD = new Set(['kring.sensitive', 'kring.noDiff'])
const GROUP_OF_RULE = {
    fill: ['hierarchy', 'tree.noConnection', 'connection.empty', 'bord.empty', 'diff.empty', 'kring.empty', 'symbol.empty', 'switch.empty', 'kring.duplicate', 'earth'],
    look: ['kring.dedicated:warn'],
    last: ['measure.earth:info'],
}
const groupOfIssue = (issue) => {
    for (const [group, rules] of Object.entries(GROUP_OF_RULE)) if (rules.includes(issue.rule) || rules.includes(issue.rule + ':' + issue.level)) return group
    return issue.level === 'info' ? 'tips' : 'fix'
}
const ARTICLES = Object.fromEntries(RULE_CATALOG.flatMap((group) => group.rules.map((rule) => [rule.id, rule.article])))
/** The rules whose job has a text of its own (work.rules.<rule>); any other one is told in the words of Controleer. */
export const TOLD_RULES = new Set(['kring.sensitive', 'kring.noDiff', 'main.diff', 'ev.differential', 'kring.stop', 'kring.dedicated', 'hierarchy', 'kring.empty', 'measure.earth', 'earth', 'kring.cable', 'kring.section'])
const LEVEL = {error: 0, warn: 1, info: 2}

/**
 * The jobs: [{key, kind, group, level, count, board, boardIndex, circuits: [ids], issues, told, article, action}]. `kind` picks the text (`told`: a
 * rule with one of its own, work.rules.*); `action` is
 * where it is done (App.jsx, navigate). rows: circuitRows(project); issues: those of Controleer.
 */
export const workList = (project, rows, issues) => {
    const jobs = [],
        rowOf = new Map(rows.map((row) => [row.id, row])),
        // the circuit an issue is about: the element itself or the circuit above it
        circuitOf = new Map(rows.flatMap((row) => [[row.id, row], ...row.points.map((point) => [point.id, row])])),
        boards = project.een.map((page) => page.name)

    // to look up in the house: the circuits nobody tested, per board
    boards.forEach((board, boardIndex) => {
        const open = rows.filter((row) => row.page === boardIndex && ROW_FILTERS.toTest(row))
        if (open.length) jobs.push({key: 'test:' + boardIndex, kind: 'test', group: 'look', level: 'warn', count: open.length, board, boardIndex, circuits: open.map((row) => row.id), action: {to: 'circuits', view: 'test', page: boardIndex}})
    })
    const known = withoutGoneChecks(project),
        asks = openNotes(known, 'ask').filter(({id}) => rowOf.has(id)),
        fixes = openNotes(known, 'fix').filter(({id}) => rowOf.has(id))
    if (asks.length) jobs.push({key: 'ask', kind: 'ask', group: 'look', level: 'warn', count: asks.length, circuits: asks.map(({id}) => id), notes: asks, action: {to: 'circuits', filter: 'toAsk'}})
    const questions = openQuestions(project)
    if (questions.length) jobs.push({key: 'questions', kind: 'questions', group: 'look', level: 'warn', count: questions.length, action: {to: 'schema', page: questions[0].page, node: questions[0].id}})
    const points = planPoints(project),
        loose = points.filter((point) => !point.circuit && !point.linked)
    if (loose.length) jobs.push({key: 'loose', kind: 'loose', group: 'look', level: 'warn', count: loose.length, action: {to: 'plan', page: loose[0].page, circuit: WITHOUT_CIRCUIT}})

    // to put right in the board or the house: what the user wrote down, then what Controleer found
    if (fixes.length) jobs.push({key: 'fixes', kind: 'fixes', group: 'fix', level: 'warn', count: fixes.length, circuits: fixes.map(({id}) => id), notes: fixes, action: {to: 'circuits', filter: 'toFix'}})
    const said = new Set(issues.map((issue) => issue.rule)),
        wanted = (job) => JOB_RULES[job].some((rule) => said.has(rule)),
        noCable = rows.filter(ROW_FILTERS.noCable),
        differentials = differentialRows(project).filter((row) => !row.diffType || !row.delta),
        unplaced = unplacedNodes(project),
        noLetter = rows.filter((row) => !/^\p{Lu}/u.test(row.letter)),
        missing = REQUIRED_FOOTER_FIELDS.filter((field) => !String(project.footer?.[field] ?? '').trim()),
        found = {cables: noCable, differentials, unplaced, letters: noLetter, footer: missing},
        ownJobs = new Set(Object.keys(JOB_RULES).filter((job) => wanted(job) && found[job].length)),
        covered = new Set([...ownJobs].flatMap((job) => JOB_RULES[job])),
        // a text of its own only says what is true for this issue: a value that is too high is not one that is missing
        isTold = (issue) =>
            TOLD_RULES.has(issue.rule) &&
            !(issue.rule === 'measure.earth' && issue.level !== 'info') &&
            !(issue.rule === 'main.diff' && project.een.some((page) => isDifferentialProtection(findNode(page.tree, issue.nodeId)?.p)))
    const bundles = new Map()
    issues
        .filter((issue) => !covered.has(issue.rule))
        .forEach((issue) => {
            const row = circuitOf.get(issue.nodeId),
                boardIndex = PER_BOARD.has(issue.rule) ? issue.page : null,
                key = issue.rule + ':' + issue.level + (boardIndex == null ? '' : ':' + boardIndex),
                bundle = bundles.get(key) || {key, kind: 'rule', rule: issue.rule, told: isTold(issue), group: groupOfIssue(issue), level: issue.level, boardIndex, board: boardIndex == null ? '' : boards[boardIndex], circuits: [], issues: [], article: ARTICLES[issue.rule] || ''}
            bundle.issues.push(issue)
            if (row && !bundle.circuits.includes(row.id)) bundle.circuits.push(row.id)
            bundles.set(key, bundle)
        })
    bundles.forEach((bundle) => {
        const [first] = bundle.issues
        jobs.push({...bundle, count: bundle.issues.length, action: first.nodeId ? {to: 'schema', page: first.page, node: first.nodeId} : first.rule === 'measure.earth' ? {to: 'footer', field: 'aardingsweerstand'} : {to: 'verify'}})
    })

    // to fill in here
    if (ownJobs.has('cables')) jobs.push({key: 'cables', kind: 'cables', group: 'fill', level: 'warn', count: noCable.length, circuits: noCable.map((row) => row.id), article: '3.1.2.2 a', action: {to: 'circuits', view: 'cables'}})
    if (ownJobs.has('differentials')) jobs.push({key: 'differentials', kind: 'differentials', group: 'fill', level: 'warn', count: differentials.length, article: '3.1.2.2 a', action: {to: 'circuits', view: 'cables', section: 'differentials'}})
    if (ownJobs.has('unplaced')) jobs.push({key: 'unplaced', kind: 'unplaced', group: 'fill', level: 'warn', count: unplaced.length, action: {to: 'plan'}})

    // best left until just before the inspection
    if (ownJobs.has('letters')) jobs.push({key: 'letters', kind: 'letters', group: 'last', level: 'warn', count: noLetter.length, circuits: noLetter.map((row) => row.id), article: '3.1.2.1 a', action: {to: 'inspect', section: 'letters'}})
    if (ownJobs.has('footer')) jobs.push({key: 'footer', kind: 'footer', group: 'last', level: 'warn', count: missing.length, fields: missing, article: '3.1.2', action: {to: 'inspect', section: 'footer'}})

    const order = new Map(jobs.map((job, index) => [job, index]))
    return jobs.sort((a, b) => WORK_GROUPS.indexOf(a.group) - WORK_GROUPS.indexOf(b.group) || (a.group === 'look' ? 0 : LEVEL[a.level] - LEVEL[b.level]) || order.get(a) - order.get(b))
}

/** The jobs of a group. */
export const jobsOf = (jobs, group) => jobs.filter((job) => job.group === group)

/**
 * What to go on with: {house, desk}: the first job for somebody who walks through the house, and the first one for behind the computer. In the
 * house it is the board where most was tested already; at the desk first what is wrong in the drawing, then the cables.
 */
export const nextJobs = (jobs, rows) => {
    const tests = jobs.filter((job) => job.kind === 'test'),
        done = (job) => rows.filter((row) => row.page === job.boardIndex && row.status === 'tested' && !row.feeder).length,
        begun = tests.reduce((best, job) => (done(job) > (best ? done(best) : 0) ? job : best), null),
        fill = jobsOf(jobs, 'fill')
    return {
        house: begun || tests[0] || jobsOf(jobs, 'look').find((job) => job.kind !== 'questions') || null,
        desk: fill.find((job) => job.level === 'error') || fill.find((job) => job.kind === 'cables') || fill[0] || jobsOf(jobs, 'last')[0] || null,
    }
}

/** For the page Naar keuring: {tested, total, errors, warnings}. */
export const readiness = (rows, issues) => {
    const {tested, total} = testProgress(rows)
    return {tested, total, errors: issues.filter((issue) => issue.level === 'error').length, warnings: issues.filter((issue) => issue.level === 'warn').length}
}
export {UNKNOWN}

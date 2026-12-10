// Slots and page patterns: the vocabulary that stays the same whichever design system a team uses.
//
// A slot is a reusable organism that does one job a person recognises ("narrow a long list", "confirm something hard to undo"). It holds a
// stable id, the job, a props contract (what data it takes), the states it must be able to show (empty, loading, error, many rows...) and its
// accessibility requirements. A design system fills a slot through a mapping (SlotMapping): which of its components are composed, how the
// slot's props reach them, and what does not fit yet. A page pattern arranges slots for one job and references slots only, so the same
// pattern renders in any system that maps them.
//
// Everything here is data plus deterministic checks: the same pattern gives the same problems everywhere. The starter slots are in
// starterSlots.ts; a team's own page patterns and its system's mappings travel in its rule pack (pack.ts).
/** The states a slot can be asked to show. A mapping must be able to show every state its slot lists. */
export const SLOT_STATES = ['default', 'empty', 'loading', 'error', 'many', 'selected', 'expanded', 'disabled', 'open', 'closed', 'dirty', 'saving', 'done'];
/** Slots are grouped by the job a person is doing on the page. */
export const SLOT_GROUPS = ['orient', 'find-and-compare', 'understand', 'decide-and-approve', 'create-and-edit', 'collaborate-and-administer', 'states'];
export const SLOT_SECTIONS = ['slots', 'data-visualization'];
/** What every chart shares, whatever it draws: a title and a written summary, the units, its series and rows (the same rows draw the
 *  "Show as table" view), and the states it shows in place of the plot. A chart slot adds its own props to these (chartSlot). */
export const CHART_CONTRACT = {
    props: {
        title: { type: 'text', required: true, description: 'What the chart shows, named the way the page names it' },
        summary: { type: 'text', required: true, description: 'The finding in one sentence, with its number: read by screen readers and shown with the chart' },
        units: { type: 'text', required: true, description: 'The units of the values (accounts, %, USD), shown on the axis, in tooltips and in the table headers' },
        series: {
            type: 'list', required: true, description: 'The series, in the order they take chart-1 to chart-8; more than eight fold into "Other"',
            of: { key: { type: 'text', required: true, description: 'The row field that holds this series\' values' }, name: { type: 'text', required: true, description: 'The name the legend, tooltips and table use' } },
        },
        rows: { type: 'records', required: true, description: 'One row per point or category, with a field per series key: the same rows draw the plot and the table' },
        asOf: { type: 'date', description: 'When the data was last brought up to date' },
    },
    states: ['default', 'empty', 'loading', 'error'],
    a11y: [
        'A title and a one-sentence summary of what it shows, read by screen readers and shown with the chart',
        'The same numbers as a table ("Show as table"), with the units in the column headers',
        'Series and status are never told apart by colour alone: a legend whenever there are two or more series, direct labels for up to four',
        'A tooltip opens on keyboard focus as well as hover, gives the exact value with its units, and closes with Escape',
        'Series take the chart colour tokens in order and keep their colour when another series is hidden or filtered out',
        'Empty, loading and error show in place of the plot, never a blank or broken chart',
    ],
};
/** A chart slot: its own props, states and requirements on top of the whole chart contract. */
export function chartSlot(slot) {
    return {
        ...slot,
        section: 'data-visualization',
        chart: true,
        props: { ...CHART_CONTRACT.props, ...slot.props },
        states: [...CHART_CONTRACT.states, ...slot.states.filter((st) => !CHART_CONTRACT.states.includes(st))],
        a11y: [...CHART_CONTRACT.a11y, ...slot.a11y.filter((a) => !CHART_CONTRACT.a11y.includes(a))],
    };
}
const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const DATA_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const isBinding = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && '$data' in v;
/** Everything wrong with a set of slot definitions. Empty = sound. */
export function validateSlots(slots) {
    const problems = [];
    const seen = new Set();
    for (const s of slots) {
        const at = `slot ${s.id}`;
        if (!ID.test(s.id))
            problems.push(`${at}: the id must be lower-case words joined by hyphens`);
        if (seen.has(s.id))
            problems.push(`${at}: defined twice`);
        seen.add(s.id);
        if (!s.job?.trim())
            problems.push(`${at}: says no job`);
        if (!SLOT_GROUPS.includes(s.group))
            problems.push(`${at}: group "${s.group}" is not one of ${SLOT_GROUPS.join(', ')}`);
        if (!s.states?.length)
            problems.push(`${at}: lists no states`);
        for (const st of s.states ?? [])
            if (!SLOT_STATES.includes(st))
                problems.push(`${at}: state "${st}" is not one of ${SLOT_STATES.join(', ')}`);
        if (!s.a11y?.length)
            problems.push(`${at}: lists no accessibility requirements`);
        if (s.section !== undefined && !SLOT_SECTIONS.includes(s.section))
            problems.push(`${at}: section "${s.section}" is not one of ${SLOT_SECTIONS.join(', ')}`);
        if (s.chart) {
            if (s.section !== 'data-visualization')
                problems.push(`${at}: a chart is listed under data-visualization`);
            for (const [name, spec] of Object.entries(CHART_CONTRACT.props)) {
                const own = s.props?.[name];
                if (!own)
                    problems.push(`${at}: a chart needs the contract's ${name} prop`);
                else if (own.type !== spec.type || !!own.required !== !!spec.required)
                    problems.push(`${at}: prop ${name} must be the contract's (${spec.type}${spec.required ? ', required' : ''})`);
            }
            for (const st of CHART_CONTRACT.states)
                if (!s.states?.includes(st))
                    problems.push(`${at}: a chart shows the ${st} state`);
            for (const a of CHART_CONTRACT.a11y)
                if (!s.a11y?.includes(a))
                    problems.push(`${at}: a chart keeps the contract's requirement "${a}"`);
        }
        problems.push(...specProblems(s.props ?? {}, at));
    }
    return problems;
}
function specProblems(props, at) {
    const problems = [];
    for (const [name, spec] of Object.entries(props)) {
        if (!spec.description?.trim())
            problems.push(`${at}: prop ${name} has no description`);
        if (spec.type === 'enum' && !spec.values?.length)
            problems.push(`${at}: prop ${name} is an enum with no values`);
        if (spec.type === 'list')
            problems.push(...specProblems(spec.of ?? {}, `${at}: ${name}[]`));
    }
    return problems;
}
/** Everything wrong with a page pattern, given the slots it may use. Empty = it can render in any system that maps those slots. */
export function validatePattern(pattern, slots) {
    const problems = [];
    const byId = new Map(slots.map((s) => [s.id, s]));
    if (!ID.test(pattern.id ?? ''))
        problems.push('the pattern id must be lower-case words joined by hyphens');
    if (!pattern.job?.trim())
        problems.push('the pattern says no job');
    if (!pattern.title?.trim())
        problems.push('the pattern has no title');
    if (!pattern.slots?.length)
        problems.push('the pattern places no slots');
    const walk = (nodes, path) => nodes.forEach((node, i) => {
        const at = `${path}[${i}] (${node.slot})`;
        const slot = byId.get(node.slot);
        if (!slot) {
            problems.push(`${at}: there is no slot "${node.slot}"`);
            return;
        }
        if (node.area && !['header', 'main', 'aside'].includes(node.area))
            problems.push(`${at}: area "${node.area}" is not header, main or aside`);
        problems.push(...propProblems(node.props ?? {}, slot.props, at));
        if (node.children?.length) {
            if (!slot.children)
                problems.push(`${at}: ${slot.id} cannot hold other slots`);
            else
                walk(node.children, `${at}.children`);
        }
    });
    walk(pattern.slots ?? [], 'slots');
    return problems;
}
function propProblems(values, specs, at) {
    const problems = [];
    for (const name of Object.keys(values))
        if (!(name in specs))
            problems.push(`${at}: there is no prop "${name}"`);
    for (const [name, spec] of Object.entries(specs)) {
        const v = values[name];
        if (v === undefined || v === null) {
            if (spec.required)
                problems.push(`${at}: ${name} is required`);
            continue;
        }
        if (isBinding(v)) {
            if (typeof v.$data !== 'string' || !DATA_PATH.test(v.$data))
                problems.push(`${at}: ${name} binds to "${String(v.$data)}", which is not a data path like "requests" or "account.owner"`);
            continue;
        }
        const wrong = typeProblem(v, spec);
        if (wrong)
            problems.push(`${at}: ${name} ${wrong}`);
        if (spec.type === 'list' && Array.isArray(v)) {
            v.forEach((item, j) => {
                if (item && typeof item === 'object' && !Array.isArray(item) && !isBinding(item))
                    problems.push(...propProblems(item, spec.of, `${at}: ${name}[${j}]`));
                else if (!isBinding(item))
                    problems.push(`${at}: ${name}[${j}] must be an object`);
            });
        }
    }
    return problems;
}
function typeProblem(v, spec) {
    switch (spec.type) {
        case 'text':
        case 'action': return typeof v === 'string' ? null : 'must be text';
        case 'number': return typeof v === 'number' && Number.isFinite(v) ? null : 'must be a number';
        case 'boolean': return typeof v === 'boolean' ? null : 'must be true or false';
        case 'date': return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? null : 'must be a date (YYYY-MM-DD)';
        case 'enum': return typeof v === 'string' && spec.values.includes(v) ? null : `must be one of ${spec.values.join(', ')}`;
        case 'list': return Array.isArray(v) ? null : 'must be a list';
        case 'records': return Array.isArray(v) && v.every((r) => r && typeof r === 'object' && !Array.isArray(r)) ? null : 'must be a list of rows';
    }
}
/** Everything wrong with one mapping, given the slots and, when known, the library's package and allowlist (a component imported from the
 *  library must be allowed, or code built from the mapping would fail the source rules). Empty = the mapping is complete; it can still
 *  have gaps, which say where it falls short in words. */
export function validateMapping(mapping, slots, library) {
    const at = `mapping ${mapping.slot}`;
    const slot = slots.find((s) => s.id === mapping.slot);
    if (!slot)
        return [`${at}: there is no slot "${mapping.slot}"`];
    const problems = [];
    const allowed = new Set(library?.allowed ?? []);
    if (!mapping.components?.length)
        problems.push(`${at}: names no components`);
    for (const c of mapping.components ?? []) {
        if (!c.name?.trim() || !c.import?.trim())
            problems.push(`${at}: a component needs a name and an import`);
        else if (library && c.import === library.package && !allowed.has(c.name))
            problems.push(`${at}: ${c.name} is not in the allowlist, so code that uses it fails the source rules`);
    }
    const props = mapping.props ?? {};
    for (const [name, how] of Object.entries(props)) {
        if (!(name in slot.props))
            problems.push(`${at}: the slot has no prop "${name}"`);
        else if (typeof how !== 'string' || !how.trim())
            problems.push(`${at}: says nothing about how ${name} is passed`);
    }
    for (const [name, spec] of Object.entries(slot.props))
        if (spec.required && !(name in props))
            problems.push(`${at}: the required prop ${name} is not mapped`);
    const states = mapping.states ?? {};
    for (const [state, how] of Object.entries(states)) {
        if (!slot.states.includes(state))
            problems.push(`${at}: the slot does not list the state "${state}"`);
        else if (typeof how !== 'string' || !how.trim())
            problems.push(`${at}: says nothing about how the ${state} state is shown`);
    }
    for (const state of slot.states)
        if (!(state in states))
            problems.push(`${at}: does not say how the ${state} state is shown`);
    if (!Array.isArray(mapping.gaps) || mapping.gaps.some((g) => typeof g !== 'string' || !g.trim()))
        problems.push(`${at}: gaps must be a list of sentences (empty for a full fit)`);
    if (mapping.confirmedBy !== null && (typeof mapping.confirmedBy !== 'string' || !mapping.confirmedBy.trim()))
        problems.push(`${at}: confirmedBy is a person's name or null`);
    return problems;
}
/** A system's mappings together: each one's problems, a slot mapped twice, and which of the slots are not mapped yet. */
export function checkMappings(mappings, slots, library) {
    const problems = mappings.flatMap((m) => validateMapping(m, slots, library));
    const seen = new Set();
    for (const m of mappings) {
        if (seen.has(m.slot))
            problems.push(`mapping ${m.slot}: mapped twice`);
        seen.add(m.slot);
    }
    return { problems, mapped: slots.filter((s) => seen.has(s.id)).map((s) => s.id), unmapped: slots.filter((s) => !seen.has(s.id)).map((s) => s.id) };
}
/** The slot ids a pattern uses, in first-use order (children included): what a system must map before the pattern renders there. */
export function slotsUsed(pattern) {
    const out = [];
    const walk = (nodes) => nodes.forEach((n) => { if (!out.includes(n.slot))
        out.push(n.slot); walk(n.children ?? []); });
    walk(pattern.slots ?? []);
    return out;
}
/**
 * A pattern with its data filled in: every { $data } binding replaced by the value at its path in `data` (fixtures in a preview, the real
 * API's answer once wired), then checked against the slot contracts, so a binding to data that is missing or the wrong shape is a problem
 * in words, never a blank or broken drawing. The pattern itself is not changed.
 */
export function bindPattern(pattern, data, slots) {
    const problems = [];
    const lookup = (path, at) => {
        let v = data;
        for (const key of path.split('.')) {
            if (!v || typeof v !== 'object' || Array.isArray(v) || !Object.prototype.hasOwnProperty.call(v, key)) {
                problems.push(`${at}: the data has nothing at "${path}"`);
                return undefined;
            }
            v = v[key];
        }
        return v;
    };
    const fill = (v, at) => {
        if (isBinding(v))
            return typeof v.$data === 'string' && DATA_PATH.test(v.$data) ? lookup(v.$data, at) : v;
        if (Array.isArray(v))
            return v.map((item, i) => fill(item, `${at}[${i}]`) ?? null);
        if (v && typeof v === 'object')
            return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, `${at}.${k}`) ?? null]));
        return v;
    };
    const walk = (nodes, path) => nodes.map((node, i) => {
        const at = `${path}[${i}] (${node.slot})`;
        const props = {};
        for (const [name, v] of Object.entries(node.props ?? {})) {
            const filled = fill(v, `${at}: ${name}`);
            if (filled !== undefined)
                props[name] = filled;
        }
        return { ...node, props, ...(node.children ? { children: walk(node.children, `${at}.children`) } : {}) };
    });
    const bound = { ...pattern, slots: walk(pattern.slots ?? [], 'slots') };
    problems.push(...validatePattern(bound, slots));
    return { pattern: bound, problems };
}

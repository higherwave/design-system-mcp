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
/** The slot ids a pattern uses, in first-use order (children included): what a system must map before the pattern renders there. */
export function slotsUsed(pattern) {
    const out = [];
    const walk = (nodes) => nodes.forEach((n) => { if (!out.includes(n.slot))
        out.push(n.slot); walk(n.children ?? []); });
    walk(pattern.slots ?? []);
    return out;
}

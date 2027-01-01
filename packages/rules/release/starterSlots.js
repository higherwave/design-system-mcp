// The starter slots: the organisms the first release maps in every design system (18 of the 32 drawn from pages Signal Flow ships; decided
// Dec 9, 2026), and the chart slots (data visualization, from Dec 10, 2026: trend over time and compare categories first). The other 14 (step-rail, grouped-list, recommendation-strip, trend-row, evidence-list, journey-map, priority-tree,
// approval-steps, measure-card, verdict-panel, writer-with-preview, long-text-clamp, activity-log, connection-card) come in a later release.
//
// Changing a slot's id, removing a prop or making a prop required breaks every pattern and mapping that uses it: add, don't change.
import { chartSlot } from './slots.js';
const text = (description, required = false) => ({ type: 'text', description, ...(required ? { required } : {}) });
const action = (description, required = false) => ({ type: 'action', description, ...(required ? { required } : {}) });
const columns = {
    type: 'list',
    required: true,
    description: 'The columns, in order',
    of: {
        key: text('The row field the column shows', true), label: text('The column heading', true), sortable: { type: 'boolean', description: 'Whether people can sort by it' }, align: { type: 'enum', values: ['start', 'end'], description: 'Numbers align to the end' },
        kind: { type: 'enum', values: ['text', 'trend'], description: 'trend: the row field holds recent values, oldest first, drawn as a small line with the latest value and its direction in words' },
    },
};
const rows = { type: 'records', required: true, description: 'The rows, each with a field per column key and an id' };
export const STARTER_SLOTS = [
    // Orient
    {
        id: 'page-title-region', group: 'orient', job: 'Name the page and split it into views',
        props: {
            title: text('The page name', true),
            description: text('One line on what the page is for'),
            tabs: { type: 'list', description: 'Views of the page', of: { id: text('Stable id', true), label: text('Tab label', true) } },
            selectedTab: text('Id of the tab showing'),
            primaryAction: action('The one main action for the page'),
            ranges: { type: 'list', description: 'Time ranges the whole page can show; one control for every chart and figure on it', of: { id: text('Stable id', true), label: text('Range label ("Last 90 days")', true) } },
            selectedRange: text('Id of the range showing'),
        },
        states: ['default'],
        a11y: ['The title is the page\'s only level-one heading', 'Tabs are a tab list: arrow keys move between them and the selected one is announced', 'A time range is one labelled control ("Time range") that applies to the whole page'],
    },
    {
        id: 'detail-panel', group: 'orient', job: 'Open one item beside the list without leaving it', children: true,
        props: { title: text('What the panel shows', true), open: { type: 'boolean', description: 'Whether it is open' }, closeLabel: text('Name of the close button (default "Close")') },
        states: ['open', 'closed'],
        a11y: ['Focus moves into the panel when it opens and back to what opened it when it closes', 'Escape closes it', 'The panel is labelled by its title'],
    },
    {
        id: 'edit-bar', group: 'orient', job: 'Hold staged changes until saved or cancelled',
        props: { changes: { type: 'number', required: true, description: 'How many changes are staged' }, save: action('Save the changes', true), cancel: action('Discard them', true), error: text('Why saving failed') },
        states: ['dirty', 'saving', 'error'],
        a11y: ['The number of staged changes is announced politely when it changes', 'It does not trap focus; Save and Cancel are reachable by keyboard'],
    },
    {
        id: 'page-banner', group: 'orient', job: 'Say something about the whole page until dealt with',
        props: { kind: { type: 'enum', values: ['info', 'success', 'warning', 'error'], required: true, description: 'How serious it is' }, title: text('The point, in a few words', true), message: text('What it means and what to do', true), action: action('The way to deal with it'), dismissible: { type: 'boolean', description: 'Whether people can close it' } },
        states: ['default'],
        a11y: ['Errors are announced as alerts, the rest as status', 'The kind is said in words or an icon with a name, never by colour alone', 'A close button has an accessible name'],
    },
    {
        id: 'inline-notice', group: 'orient', job: 'Say something next to what it is about: a flag on one item with its fix, or how an action on a section went',
        props: { kind: { type: 'enum', values: ['info', 'success', 'warning', 'error'], required: true, description: 'How serious it is, or that it worked' }, message: text('What is wrong, or what happened', true), fix: text('How to put it right') },
        states: ['default'],
        a11y: ['A notice about one item is tied to it (described-by); one about a section or an action is announced, an error as an alert and the rest as status', 'Not conveyed by colour alone'],
    },
    // Find and compare
    {
        id: 'filter-rail', group: 'find-and-compare', job: 'Narrow a long list by a few facets',
        props: {
            facets: { type: 'list', required: true, description: 'The facets', of: { id: text('Stable id', true), label: text('Facet name', true), options: { type: 'list', required: true, description: 'Its values', of: { value: text('Value', true), label: text('Label', true), count: { type: 'number', description: 'How many items have it' } } } } },
            applied: { type: 'records', description: 'The filters on now: { facet, value }' },
            clear: action('Remove every filter'),
        },
        states: ['default', 'selected', 'empty'],
        a11y: ['Each facet is a labelled group', 'The number of filters on is announced', 'A clear-all control is reachable by keyboard'],
    },
    {
        id: 'data-table', group: 'find-and-compare', job: 'Scan and sort rows, open one',
        props: { title: text('What the rows are'), columns, rows, open: action('Open a row') },
        states: ['default', 'empty', 'loading', 'error', 'many'],
        a11y: ['A real table with header cells', 'Sortable headers are buttons that announce the sort direction', 'Opening a row works from the keyboard'],
    },
    {
        id: 'expandable-table', group: 'find-and-compare', job: 'See more about a row in place',
        props: { title: text('What the rows are'), columns, rows, detailKey: text('The row field shown when a row is expanded', true) },
        states: ['default', 'empty', 'loading', 'error', 'many', 'expanded'],
        a11y: ['Each expand control says whether it is expanded and names its row', 'The expanded detail follows its row in reading order'],
    },
    {
        id: 'bulk-action-table', group: 'find-and-compare', job: 'Choose rows and act on all of them',
        props: {
            title: text('What the rows are'), columns, rows,
            bulkActions: { type: 'list', required: true, description: 'What can be done to the chosen rows', of: { label: text('Action label', true), intent: { type: 'enum', values: ['primary', 'danger'], description: 'Danger asks for confirmation' } } },
        },
        states: ['default', 'empty', 'loading', 'error', 'many', 'selected'],
        a11y: ['The select-all box and every row box are labelled (each by its row)', 'How many rows are chosen is announced', 'Bulk actions appear in reading order after the selection'],
    },
    {
        id: 'filter-bar', group: 'find-and-compare', job: 'Search and narrow a list from one row above it',
        props: {
            search: text('What the search box searches ("Search requests")', true),
            filters: { type: 'list', description: 'The choices beside the search, each with one value at a time', of: { id: text('Stable id', true), label: text('What it narrows by', true), options: { type: 'list', required: true, description: 'The values', of: { value: text('Stable value', true), label: text('Value label', true) } } } },
        },
        states: ['default', 'selected'],
        a11y: ['The search and every filter have a label', 'The number of results is said when it changes', 'The row wraps onto more lines rather than hiding a control'],
    },
    {
        id: 'collapsible-card', group: 'orient', job: 'Keep a section of a page closed until it is wanted', children: true,
        props: { title: text('What the section holds', true), summary: text('One line that is read while it is closed'), open: { type: 'boolean', description: 'Whether it starts open' } },
        states: ['closed', 'open'],
        a11y: ['The title is a heading holding a button that says whether it is expanded', 'What is closed is not reachable by keyboard'],
    },
    {
        id: 'status-card-grid', group: 'find-and-compare', job: 'Browse items as cards with where each stands',
        props: {
            cards: { type: 'list', required: true, description: 'The cards', of: { id: text('Stable id', true), title: text('Card title', true), status: text('Where it stands, in words'), statusKind: { type: 'enum', values: ['neutral', 'info', 'success', 'warning', 'error'], description: 'Tone of the status' }, meta: text('A short line under the title'), description: text('A sentence about it') } },
            open: action('Open a card'),
        },
        states: ['default', 'empty', 'loading', 'many'],
        a11y: ['The cards are a list; each card is one link or button named by its title', 'Status is said in words, never by colour alone'],
    },
    {
        id: 'step-card', group: 'find-and-compare', job: 'One step or fact in an ordered explanation, with where it came from and how sure we are',
        props: {
            number: { type: 'number', description: 'The step\'s place in the order, shown in a small round badge' },
            text: text('What happens at this step, in one or two sentences', true),
            source: text('Where it came from, one short line under the text'),
            status: text('How sure we are, in words ("Confirmed", "Inferred", "From config")'),
            statusKind: { type: 'enum', values: ['neutral', 'info', 'success', 'warning', 'error'], description: 'Tone of the status' },
            needsAnswer: { type: 'boolean', description: 'Whether a person is asked to confirm or correct this step: the card is marked and shows its actions' },
            actions: { type: 'list', description: 'What a person can do about the step (confirm, correct, add why); the first is the main one', of: { id: text('Stable id', true), label: text('Button label', true) } },
        },
        states: ['default'],
        a11y: ['The cards sit in an ordered list; the badge number is decoration because the list already says the order', 'Status is said in words, never by colour alone, and a card that asks for an answer says so in its status or text as well as in its marking', 'Each action is a real button named for what it does to this step'],
    },
    {
        id: 'side-nav', group: 'orient', job: 'Move between the sections of a product, with links grouped under short labels',
        props: {
            title: text('The product or area the navigation belongs to'),
            label: text('The name of the navigation landmark (default "Sections")'),
            items: { type: 'list', required: true, description: 'The main links, in order', of: { id: text('Stable id', true), label: text('Link text, with a count in it if there is one ("Review packets (1)")', true), current: { type: 'boolean', description: 'Whether it is the page shown' } } },
            groups: { type: 'list', description: 'Further links under a short label ("Domains")', of: { label: text('The group label', true), items: { type: 'list', required: true, description: 'The links in the group', of: { id: text('Stable id', true), label: text('Link text', true), current: { type: 'boolean', description: 'Whether it is the page or filter shown' } } } } },
        },
        states: ['default'],
        a11y: ['It is a navigation landmark with its own name; the current link is marked as the current page', 'A group label names the list under it and is not a link; it uses the eyebrow-sm type role', 'Every link is a real link or button, reachable by Tab'],
    },
    // Understand
    {
        id: 'key-figures', group: 'understand', section: 'data-visualization', job: 'The few numbers that matter first, each named',
        props: { figures: { type: 'list', required: true, description: 'The figures', of: { label: text('What it measures', true), value: text('The value, formatted', true), change: text('Change, formatted'), trend: { type: 'enum', values: ['up', 'down', 'flat'], description: 'Direction' }, history: { type: 'list', description: 'Recent values, oldest first, drawn as a small line under the figure', of: { value: { type: 'number', required: true, description: 'One value' } } } } } },
        states: ['default', 'loading'],
        a11y: ['Each value is read with its label', 'A trend is said in words as well as by an arrow', 'A small line of recent values is decoration: what it shows is said in the change text'],
    },
    // Charts: each is a job, not a chart type, and carries the whole chart contract (title, summary, units, series, rows, the table view and
    // the empty, loading and error states). Interactions: tooltips on hover and keyboard focus, legend toggles, "Show as table"; no drill-down.
    chartSlot({
        id: 'trend-over-time', group: 'understand', job: 'How a measure moves over time, one line per series, against a target when there is one',
        props: {
            x: text('The row field that holds the period (a month, a week, a date), oldest row first', true),
            target: { type: 'number', description: 'A level to compare against, drawn as a labelled line across the plot' },
            targetLabel: text('What the target is called, shown on its line ("Target 75")'),
        },
        states: [],
        a11y: ['Time runs left to right, oldest first, with the periods named on the axis', 'A target is a labelled line, never only a colour or a shaded band'],
    }),
    chartSlot({
        id: 'compare-categories', group: 'understand', job: 'Compare one measure across categories, as bars that start at zero',
        props: {
            category: text('The row field that names each bar', true),
            sort: { type: 'enum', values: ['value', 'name'], description: 'The order the bars start in (largest first, or by name); the reader can change it' },
        },
        states: [],
        a11y: ['Bars start at zero, so their lengths compare honestly', 'The sort is a control that says which order is on, in words'],
    }),
    chartSlot({
        id: 'part-of-whole', group: 'understand', job: 'How a total splits into a few parts, each with its share',
        props: {
            category: text('The row field that names each part', true),
            status: text('The row field that holds each part\'s status (good, warning, bad), when the parts are statuses: they then take the status colours'),
        },
        states: [],
        a11y: ['Five parts at most; smaller ones fold into "Other"', 'Each part says its share in words (a percent) as well as its size', 'Parts that are statuses take the status colours and are always named, never told apart by colour alone'],
    }),
    // Decide and approve
    {
        id: 'choice-cards', group: 'decide-and-approve', job: 'Pick one of a few options, see which is picked',
        props: { label: text('The question', true), options: { type: 'list', required: true, description: 'The options', of: { id: text('Stable id', true), title: text('Option title', true), description: text('What choosing it means') } }, selected: text('Id of the chosen option') },
        states: ['default', 'selected', 'disabled'],
        a11y: ['A radio group with the question as its label', 'The chosen option is announced; arrow keys move between options'],
    },
    {
        id: 'confirm-dialog', group: 'decide-and-approve', job: 'Confirm an action that is hard to undo',
        props: { title: text('What is about to happen', true), message: text('The consequence, in a sentence', true), confirm: action('The action, named by what it does ("Delete 3 projects")', true), cancel: action('Back out'), danger: { type: 'boolean', description: 'Whether it destroys something' }, open: { type: 'boolean', description: 'Whether it is showing' } },
        states: ['open', 'closed', 'saving'],
        a11y: ['An alert dialog, labelled by its title and described by its message', 'Focus starts on the least destructive choice; Escape cancels', 'Focus returns to what opened it'],
    },
    // Create and edit
    {
        id: 'setup-wizard', group: 'create-and-edit', job: 'Do a set-up in ordered steps, resumable', children: true,
        props: {
            steps: { type: 'list', required: true, description: 'The steps', of: { id: text('Stable id', true), title: text('Step title', true), status: { type: 'enum', values: ['todo', 'current', 'done', 'error'], required: true, description: 'Where the step stands' } } },
            next: action('Go to the next step'), back: action('Go back a step'),
        },
        states: ['default', 'saving', 'error', 'done'],
        a11y: ['The step list marks the current step (aria-current) and says progress in words ("Step 2 of 4")', 'Moving between steps puts focus on the step\'s heading'],
    },
    {
        id: 'form-dialog', group: 'create-and-edit', job: 'Add or change one thing without leaving the page',
        props: {
            title: text('What is being added or changed', true),
            fields: { type: 'list', required: true, description: 'A few fields, in order', of: { name: text('Field name', true), label: text('Field label', true), kind: { type: 'enum', values: ['text', 'textarea'], required: true, description: 'One line or several' }, help: text('Help under the field'), required: { type: 'boolean', description: 'Whether it must be filled' } } },
            submit: action('The action, named for what it does ("Add the request")', true),
            cancel: action('Back out (default "Cancel")'),
            error: text('Why it was not saved'),
            open: { type: 'boolean', description: 'Whether it is open' },
        },
        states: ['open', 'saving', 'error', 'closed'],
        a11y: ['It is a dialog named by its title; focus moves into it and returns to what opened it', 'Every field has a visible label; Escape and Cancel back out without saving', 'An error is announced and what was typed is kept'],
    },
    {
        id: 'form-section', group: 'create-and-edit', job: 'A titled group of fields that saves together',
        props: {
            title: text('What the fields are about', true), description: text('One line of help'),
            fields: { type: 'list', required: true, description: 'The fields', of: { name: text('Field name', true), label: text('Visible label', true), kind: { type: 'enum', values: ['text', 'number', 'textarea', 'select', 'checkbox', 'date'], required: true, description: 'Kind of input' }, required: { type: 'boolean', description: 'Whether it must be filled' }, help: text('Help under the field'), error: text('What is wrong with the value') } },
            submit: action('Save the section'),
        },
        states: ['default', 'error', 'saving', 'disabled'],
        a11y: ['Every field has a visible label', 'An error is tied to its field and announced', 'Required is said in words, not only by an asterisk'],
    },
    // States every page needs
    {
        id: 'empty-state', group: 'states', job: 'Explain why nothing is here and what to do',
        props: { title: text('Why it is empty', true), message: text('What to do about it', true), action: action('The way to fill it') },
        states: ['default'],
        a11y: ['Its heading sits at the right level for the page', 'The action is a real button or link'],
    },
    {
        id: 'loading-skeleton', group: 'states', job: 'Hold the layout while data arrives',
        props: { shape: { type: 'enum', values: ['table', 'cards', 'panel', 'form'], required: true, description: 'What is loading' }, rows: { type: 'number', description: 'How many placeholder rows' } },
        states: ['loading'],
        a11y: ['The region is marked busy and loading is announced once, not per placeholder', 'Any shimmer stops when people ask for reduced motion'],
    },
];
/**
 * The first page pattern, and the one the first release's gate renders in every system: review a list of requests, narrow it, act on
 * several, open one beside the list. Its data comes from bindings ({ $data }), so fixtures fill it in a preview and the real API once wired.
 */
export const STARTER_PATTERNS = [
    {
        id: 'review-a-list',
        job: 'Review a list of requests, narrow it, act on several and open one',
        title: 'Review requests',
        slots: [
            { slot: 'page-title-region', area: 'header', props: { title: 'Requests', description: 'Everything waiting for a decision', tabs: [{ id: 'open', label: 'Open' }, { id: 'closed', label: 'Closed' }], selectedTab: 'open', primaryAction: 'New request' } },
            { slot: 'page-banner', props: { kind: 'warning', title: { $data: 'notice.title' }, message: { $data: 'notice.message' } } },
            { slot: 'key-figures', props: { figures: { $data: 'figures' } } },
            { slot: 'filter-rail', area: 'aside', props: { facets: { $data: 'facets' }, applied: { $data: 'applied' }, clear: 'Clear filters' } },
            {
                slot: 'bulk-action-table',
                props: {
                    title: 'Requests',
                    columns: [{ key: 'title', label: 'Request', sortable: true }, { key: 'owner', label: 'Owner' }, { key: 'status', label: 'Status' }, { key: 'updated', label: 'Updated', sortable: true, align: 'end' }],
                    rows: { $data: 'requests' },
                    bulkActions: [{ label: 'Approve', intent: 'primary' }, { label: 'Reject', intent: 'danger' }],
                },
            },
            {
                slot: 'detail-panel',
                props: { title: { $data: 'selected.title' }, open: { $data: 'selected.open' } },
                children: [
                    { slot: 'inline-notice', props: { kind: 'info', message: { $data: 'selected.note' } } },
                    { slot: 'form-section', props: { title: 'Decision', fields: [{ name: 'decision', label: 'Decision', kind: 'select', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea' }], submit: 'Save decision' } },
                ],
            },
            { slot: 'confirm-dialog', props: { title: 'Reject the chosen requests?', message: { $data: 'confirm.message' }, confirm: 'Reject requests', cancel: 'Keep them', danger: true, open: { $data: 'confirm.open' } } },
        ],
    },
    /**
     * The dashboard: see how things are going over a chosen time range and find what needs attention. One range for the whole page, the few
     * figures that matter first, a trend against its target, a comparison, a split, and the rows to act on with their own small trends.
     */
    {
        id: 'monitor-performance',
        job: 'See how things are going over a chosen time range, and find what needs attention',
        title: 'Monitor performance',
        slots: [
            { slot: 'page-title-region', area: 'header', props: { title: { $data: 'title' }, description: { $data: 'description' }, ranges: { $data: 'ranges' }, selectedRange: { $data: 'selectedRange' } } },
            { slot: 'key-figures', props: { figures: { $data: 'figures' } } },
            { slot: 'trend-over-time', props: { title: { $data: 'trend.title' }, summary: { $data: 'trend.summary' }, units: { $data: 'trend.units' }, x: { $data: 'trend.x' }, series: { $data: 'trend.series' }, rows: { $data: 'trend.rows' }, target: { $data: 'trend.target' }, targetLabel: { $data: 'trend.targetLabel' }, asOf: { $data: 'asOf' } } },
            { slot: 'compare-categories', props: { title: { $data: 'compare.title' }, summary: { $data: 'compare.summary' }, units: { $data: 'compare.units' }, category: { $data: 'compare.category' }, series: { $data: 'compare.series' }, rows: { $data: 'compare.rows' }, sort: 'value', asOf: { $data: 'asOf' } } },
            { slot: 'part-of-whole', props: { title: { $data: 'split.title' }, summary: { $data: 'split.summary' }, units: { $data: 'split.units' }, category: { $data: 'split.category' }, status: { $data: 'split.status' }, series: { $data: 'split.series' }, rows: { $data: 'split.rows' }, asOf: { $data: 'asOf' } } },
            { slot: 'data-table', props: { title: { $data: 'table.title' }, columns: { $data: 'table.columns' }, rows: { $data: 'table.rows' }, open: 'Open account' } },
        ],
    },
];

# How the Harmonic design system is layered

**Foundation → Components → Page patterns → Prototypes**, each built from the levels before it.

| Level | What it holds |
|---|---|
| **Foundation** | Color, type, shape and spacing tokens |
| **Components** | Pieces built for a job, such as a data table or a confirm dialog |
| **Page patterns** | Whole pages, arranged from components |
| **Prototypes** | Working designs of a piece of work, built from all of the above |

**Elements** are the single library pieces (Button, Tag) that components are built from. A component's page lists
them under **Built from**.

## Custom components

A page pattern or prototype may need something the system does not have, such as a workflow builder.

- It is listed openly as custom, so it does not pass for part of the library.
- It still uses Foundation tokens and elements, and still passes the design and accessibility checks.
- A net new piece is a candidate to be added to the system.

## The rule for auditing a product

Anything repeated in the app is a component, built from a component, or marked as custom.

## Names in code

People read **component**. The code, the rule packs, links and the connector's tool names (`list_slots`, `get_slot`,
`?slot=`) say **slot** for the same thing.

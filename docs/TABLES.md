# The Harmonic table style

One look for every table in every app, so a person who learns one table knows them all. It applies to the `data-table` and
`expandable-table` slots (`registry/mappings/`). The library's own `Table` is kept (Carbon here); the style is added once, in a shared
table class, never per page. A raw `<table>` stays refused by the linter (`no-raw-html-primitives`), and a hand-built grid of
`div`s is not a table: use the library's `Table`.

`docs/table-style.reference.scss` is the reference for Carbon (the Signal Flow app's `src/components/DataTable.module.scss`). A system that
is not Carbon writes the same rules against its own table; the rules below are the contract.

## The look

- **Frame.** A hairline outline and the large radius, on the canvas colour. A table already inside a card or panel takes no second outline (`bare`).
- **Header.** No filled band: quiet labels in the `eyebrow` type role, sentence case, over one hairline. A sortable header looks the same, with its arrow after the label and the ink colour when it is the sorted one.
- **Rows.** One hairline between rows, none at the edges. Body text in `body-md`; the first column names the row (weight 500); a quiet cell (a time, a detail) is the muted ink.
- **Row height.** Every row is the same height: room for two lines of text and the padding (3.75rem). Text past two lines is cut with an ellipsis, and the element carries a `title` with the full text; a row never grows to fit it. A table whose cells stack two small tags (Themes) uses the taller standard row (4.75rem) for all its rows. Dense tables (an audit log) use the compact row (2.5rem).
- **Hover.** The row under the pointer takes a quiet ground (`surface-hover`). A selected row, and an opened row, keep `surface-soft`. A row you can open is one target: the name's link stretches over the row.
- **Numbers.** Right-aligned, in figures of one width, header label included.
- **Expandable rows.** A narrow chevron column first. The opened row keeps the soft ground and drops the hairline under it; its section sits on a slightly darker ground (`surface-hover`) than the row, so the two read apart, with its content aligned under the first column.
- **Links.** In the first column a link reads as the name (ink, weight 500) and takes the link colour on hover.
- **Colour.** Only tokens, so light and dark both follow; nothing is hard-coded.

## Using it

    <TableContainer className={table.table}>          // table.compact for dense tables, table.tall for stacked tags, table.bare inside a card
      <Table size="lg" aria-label="…">
        <TableHead>…<TableHeader className={table.end}>…</TableHeader></TableHead>
        <TableBody>…<TableCell><span className={table.clamp} title={text}>{text}</span></TableCell>…</TableBody>
      </Table>
    </TableContainer>

Checks that keep it so: the design-rules linter (no raw table, no hand-set colours or type), `check:tokens`, and the app's browser tests
(row heights, header alignment, hover). A change to the look is made in the one shared class, then recorded here.

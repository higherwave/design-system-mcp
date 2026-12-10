import * as React from "react"

function Card(props: React.ComponentProps<"div">) { return <div data-slot="card" {...props} /> }
function CardHeader(props: React.ComponentProps<"div">) { return <div data-slot="card-header" {...props} /> }
function CardTitle(props: React.ComponentProps<"div">) { return <div data-slot="card-title" {...props} /> }

export { Card, CardHeader, CardTitle }

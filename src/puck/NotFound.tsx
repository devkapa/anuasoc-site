import { Chrome, type Metadata } from "./shared";

export default function NotFound({ meta }: { meta: Metadata }) {
	return (
		<Chrome meta={meta}>
			<section className="section on-navy center" style={{ minHeight: "60vh", display: "grid", placeItems: "center" }}>
				<div>
					<h1>Page not found</h1>
					<p>Sorry, that page doesn’t exist.</p>
					<p>
						<a href="/">Back to the home page</a>
					</p>
				</div>
			</section>
		</Chrome>
	);
}

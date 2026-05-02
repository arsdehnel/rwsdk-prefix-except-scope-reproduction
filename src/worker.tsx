import { except, prefix, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";

export type AppContext = {};

export default defineApp([
	// Global catch-all handler — per the docs, should handle errors from '/'
	except((error: unknown) => {
		return new Response(`[GLOBAL HANDLER] ${(error as Error).message}`, {
			status: 500,
			headers: { "Content-Type": "text/plain" },
		});
	}),

	prefix("/admin", [
		// Per the docs: "An error in /admin/dashboard is first checked by the
		// admin-specific handler. If the admin handler doesn't handle it (returns
		// void), the error bubbles up to the global handler. Errors in other routes
		// (like /) are handled by the global handler."
		//
		// This is misleading. `except` inside `prefix` is NOT path-scoped.
		// It catches errors from any route compiled after it in the flat array —
		// including the '/' route below.
		//
		// To make this visible, this handler catches ALL errors (no conditional
		// void return). The '/' route ends up here instead of the global handler.
		except((error: unknown) => {
			return new Response(`[ADMIN HANDLER] ${(error as Error).message}`, {
				status: 500,
				headers: { "Content-Type": "text/plain" },
			});
		}),

		route("/dashboard", () => {
			throw new Error("admin dashboard error");
		}),
	]),

	// Per the docs, errors here should go directly to the global handler.
	// Actual: the admin handler above fires first (higher compiled array index),
	// so this route returns "[ADMIN HANDLER]" instead of "[GLOBAL HANDLER]".
	route("/", () => {
		throw new Error("home route error");
	}),
]);

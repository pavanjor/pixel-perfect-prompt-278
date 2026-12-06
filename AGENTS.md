<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- Keep overtime calculations in a pure shared module with concrete rule tests, so form previews and monthly totals use the same rules.
- Keep salary deductions and additions in the shared calculation module; independent screen visibility controls mask monetary values without changing records or exported reports.
- Capture automatic arrival from the device clock on initialization or explicit selection, never on a timer; editing saved entries switches to manual times to preserve the record.
- Store day entries in Lovable Cloud scoped to the authenticated owner; protected server functions validate input and RLS enforces private access.
- Keep the dashboard at `/` with inline account access, so the primary screen is the usable tracker rather than a sign-in landing page.
- Keep closing-period boundaries and date-to-period selection in the shared overtime module so reads, totals, saves and period deletion use the same interval.
- Render the print report from the selected period's complete authenticated records using shared calculations; print styles exclude controls and account dialogs to keep the output focused on history.
- Generate PDF files from authenticated period data with pdf-lib, preparing blobs before the download click so mobile sharing keeps user activation and long reports paginate on row boundaries.
- Offline: day records are mirrored on the device and changes made without internet are queued in `src/lib/offline-store.ts`, sent in order when the connection returns; account salary and closing settings require internet, while device shift, divisor and theme preferences save locally.
- The service worker comes from vite-plugin-pwa and registers only via `src/lib/pwa-register.ts`, never in dev or Lovable previews, so previews never serve stale code.
- Salary base, percentages and food deduction are per-account settings (overtime_settings); overtime hourly rates derive from the saved salary via hourlyRates, so every screen, report and PDF uses it.
- GPS is captured once at save time (device geolocation, works offline) when the device-level toggle is on; edits keep the original location.
- Use validated, owner-scoped device shift preferences over the account shift when present; pass selected workDays, shift and divisor to shared calculations, print and PDF so offline customization stays consistent, while legacy Saturday modes apply only without custom workDays.
- Keep bottom navigation as local dashboard views (home, register, summary) with inline profile access and history reachable from summary, so navigation preserves drafts, period, privacy and authenticated data.
- Animate separated layers of the supplied mascot with CSS and honor reduced motion; success reactions occur only after a record is saved, not after failed requests.

# Global PR House content panel

A small, browser-based preview panel for managing content sources and publishing destinations.

## Open the panel

Open `index.html` in a modern browser. The demo data and any websites you add are saved in that browser's local storage.

## What you can try

- Overview: website totals, active content, today's published items, pipeline status, activity chart, and website health.
- Websites: add, edit, filter, search, and remove source or destination websites.
- Content: filter the queue, mark an item ready, publish it in preview, and retry failed items.
- Check sources: reports which sources have rights confirmation; it does not contact any source.

## Preview limitations

This is a front-end preview. It does not fetch or scrape pages, rewrite articles, compress images, or post to a CMS. The sample stories and publish actions are illustrative only. Live scraping and publishing require a server-side service, source-specific extraction rules, and destination credentials/API access. Store those credentials on the server, not in browser storage.

## Source access and rights

The Websites table records each source's rights state. Automatic collection is considered cleared only when a source is marked Authorized or Open license verified; public visibility alone is not treated as permission to republish. The preview does not crawl or publish. For German Chronicles, DW says to contact its German News Service (GNS) for website RSS integration and to accept its RSS terms. GNS describes a separate registration-based service that includes dpa agency material, with up to ten reports per day; this applies to GNS material, not arbitrary dpa.com scraping. Confirm the applicable agreement before setting an authorized state.

# Global PR House content panel

A small, browser-based preview panel for managing content sources and publishing destinations.

## Open the panel

Open `index.html` in a modern browser. The demo data and any websites you add are saved in that browser's local storage.

## What you can try

- Overview: live counts — posts on our sites, posts published today, sites not answering, and the Pipeline status counts.
- Websites → Post counts (LIVE): total and today's posts for each of our sites (read from each site's WordPress REST API by the server), and items held / collected today per source. Refreshes every minute.
- Content: the scraper archive (every article the scraper collected), paged 50 at a time with search, source and date filters. Read-only.
- Pipeline: import → select → AI rewrite → approve → publish.
- Websites (All / Sources / Destinations): a directory kept in this browser; it does not connect to the sites.

## Preview limitations

This is a front-end preview. It does not fetch or scrape pages, rewrite articles, compress images, or post to a CMS. The sample stories and publish actions are illustrative only. Live scraping and publishing require a server-side service, source-specific extraction rules, and destination credentials/API access. Store those credentials on the server, not in browser storage.

## Source access and rights

The Websites table records each source's rights state. Automatic collection is considered cleared only when a source is marked Authorized or Open license verified; public visibility alone is not treated as permission to republish. The preview does not crawl or publish. For German Chronicles, DW says to contact its German News Service (GNS) for website RSS integration and to accept its RSS terms. GNS describes a separate registration-based service that includes dpa agency material, with up to ten reports per day; this applies to GNS material, not arbitrary dpa.com scraping. Confirm the applicable agreement before setting an authorized state.

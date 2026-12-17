-- An upload link can be for one item (#20 follow-up): the file goes straight
-- to it once uploaded (a shopping photo or receipt, a memory's photo, or a
-- new document). docs/api/mcp.md.
--
-- target: {"kind", "itemId"?, "name"?, "folder"?, "visibility"?, "label"}, or
-- null for a plain upload. attach_error: why the uploaded file couldn't go
-- to its item (it stays an unattached upload, swept after 24 hours).
ALTER TABLE upload_links ADD COLUMN target jsonb;
ALTER TABLE upload_links ADD COLUMN attach_error text;

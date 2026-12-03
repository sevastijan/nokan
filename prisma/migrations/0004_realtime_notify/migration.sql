-- Realtime without Supabase: row changes the browser listens to are announced
-- with pg_notify on channel "nokan_changes". The app holds one LISTEN
-- connection and forwards each change over SSE to the users it concerns.
-- Payloads carry ids and short previews only (NOTIFY is limited to 8000 bytes).

CREATE OR REPLACE FUNCTION nokan_notify_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    r record;
    body jsonb;
BEGIN
    IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;

    IF TG_TABLE_NAME = 'notifications' THEN
        body := jsonb_build_object('id', r.id, 'user_id', r.user_id, 'message', left(coalesce(r.message, ''), 200));
    ELSIF TG_TABLE_NAME = 'chat_messages' THEN
        body := jsonb_build_object('id', r.id, 'channel_id', r.channel_id, 'parent_id', r.parent_id, 'user_id', r.user_id,
                                   'is_deleted', r.is_deleted, 'content', left(r.content, 200));
    ELSIF TG_TABLE_NAME = 'chat_reactions' THEN
        body := jsonb_build_object('message_id', r.message_id, 'user_id', r.user_id);
    ELSIF TG_TABLE_NAME = 'chat_channel_members' THEN
        body := jsonb_build_object('channel_id', r.channel_id, 'user_id', r.user_id);
    ELSE
        RETURN NULL;
    END IF;

    PERFORM pg_notify('nokan_changes', jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP, 'row', body)::text);
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS nokan_notify_notifications ON notifications;
CREATE TRIGGER nokan_notify_notifications AFTER INSERT ON notifications
    FOR EACH ROW EXECUTE FUNCTION nokan_notify_change();

DROP TRIGGER IF EXISTS nokan_notify_chat_messages ON chat_messages;
CREATE TRIGGER nokan_notify_chat_messages AFTER INSERT OR UPDATE OR DELETE ON chat_messages
    FOR EACH ROW EXECUTE FUNCTION nokan_notify_change();

DROP TRIGGER IF EXISTS nokan_notify_chat_reactions ON chat_reactions;
CREATE TRIGGER nokan_notify_chat_reactions AFTER INSERT OR DELETE ON chat_reactions
    FOR EACH ROW EXECUTE FUNCTION nokan_notify_change();

DROP TRIGGER IF EXISTS nokan_notify_chat_channel_members ON chat_channel_members;
CREATE TRIGGER nokan_notify_chat_channel_members AFTER INSERT OR DELETE ON chat_channel_members
    FOR EACH ROW EXECUTE FUNCTION nokan_notify_change();

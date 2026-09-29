-- CA links with client consent (Run 3c). Design: docs/ca-consent-design.md.
-- Owner decisions (29 Sept 2026): only a client owner/admin may accept;
-- 30-day cool-down after reject/revoke; an accepted CA sees all past data;
-- in-app notice only.
--
-- ca_relationships becomes private: no table privilege for anon or
-- authenticated and no policies. Every read and write goes through the
-- SECURITY DEFINER functions below. A request that reaches nobody (unknown
-- email, the CA's own company, a company already requested, a cool-down)
-- still stores a pending row, with client_company_id NULL, so the CA cannot
-- tell from its list whether an email has an account. Such a row grants
-- nothing. The CA sees a client_company_id only once the link is accepted.
-- Check: scripts/sql/check_ca_consent.sql (local stack).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.ca_relationships
  ADD COLUMN status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked')),
  ADD COLUMN requested_by uuid,
  ADD COLUMN requested_email text
    CHECK (requested_email IS NULL OR requested_email = lower(requested_email)),
  ADD COLUMN ca_display_name text,
  ADD COLUMN decided_at timestamptz,
  ADD COLUMN decided_by uuid;

-- Nothing is grandfathered into access (production has 0 rows).
UPDATE public.ca_relationships r
   SET status = 'pending',
       ca_display_name = (SELECT c.name FROM public.companies c WHERE c.id = r.ca_company_id);

ALTER TABLE public.ca_relationships
  ALTER COLUMN ca_display_name SET NOT NULL,
  ALTER COLUMN client_company_id DROP NOT NULL,
  ADD CONSTRAINT ca_relationships_decided_iff_not_pending
    CHECK ((status = 'pending') = (decided_at IS NULL));

CREATE UNIQUE INDEX ca_relationships_ca_email_key
  ON public.ca_relationships (ca_company_id, requested_email);

-- ---------------------------------------------------------------------------
-- The table is private
-- ---------------------------------------------------------------------------
DROP POLICY "ca_can_manage_own_relationships" ON public.ca_relationships;
REVOKE ALL ON TABLE public.ca_relationships FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions. get_user_company_id() is not used here: it has no pinned
-- search_path and would not resolve user_profiles under search_path = ''.
-- ---------------------------------------------------------------------------

-- Client companies whose link to the caller's company is accepted. Used by
-- the four CA read policies.
CREATE FUNCTION public.ca_accepted_client_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.client_company_id
    FROM public.ca_relationships r
   WHERE r.ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
     AND r.status = 'accepted'
     AND r.client_company_id IS NOT NULL
$$;

-- CA asks for access. Returns nothing, whatever the email: the caller learns
-- only what its list shows, and every non-matching request looks pending.
CREATE FUNCTION public.request_ca_link(p_email text, p_label text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
  v_target uuid;
  v_count int;
  v_old public.ca_relationships%ROWTYPE;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can request access' USING ERRCODE = '42501';
  END IF;
  IF length(v_email) > 320 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address' USING ERRCODE = '22023';
  END IF;
  IF length(v_label) > 100 THEN
    RAISE EXCEPTION 'Label is too long (100 characters at most)' USING ERRCODE = '22023';
  END IF;

  -- 20 requests per CA company per day: rate_limits keeps one row per user
  -- (user_id references auth.users), summed over the company's users.
  INSERT INTO public.rate_limits AS rl (user_id, fn_name, window_date, count)
  VALUES (v_uid, 'request_ca_link', current_date, 1)
  ON CONFLICT (user_id, fn_name, window_date)
  DO UPDATE SET count = rl.count + 1, updated_at = now();
  SELECT coalesce(sum(rl.count), 0) INTO v_count
    FROM public.rate_limits rl
    JOIN public.user_profiles p ON p.id = rl.user_id
   WHERE p.company_id = v_co AND rl.fn_name = 'request_ca_link' AND rl.window_date = current_date;
  IF v_count > 20 THEN
    RAISE EXCEPTION 'Too many access requests today. Try again tomorrow.';
  END IF;

  -- The same email again: nothing new, unless its decision has cooled down.
  SELECT * INTO v_old FROM public.ca_relationships r
   WHERE r.ca_company_id = v_co AND r.requested_email = v_email;
  IF FOUND THEN
    IF v_old.status IN ('rejected', 'revoked') AND v_old.decided_at < now() - interval '30 days' THEN
      DELETE FROM public.ca_relationships WHERE id = v_old.id;
    ELSE
      RETURN;
    END IF;
  END IF;

  SELECT p.company_id INTO v_target FROM public.user_profiles p
   WHERE lower(p.email) = v_email ORDER BY p.created_at LIMIT 1;
  IF v_target = v_co THEN
    v_target := NULL;
  END IF;

  -- One real link per pair. A pending or accepted link, or a decision still
  -- in its 30-day cool-down, turns this request into one that reaches nobody.
  IF v_target IS NOT NULL THEN
    SELECT * INTO v_old FROM public.ca_relationships r
     WHERE r.ca_company_id = v_co AND r.client_company_id = v_target;
    IF FOUND THEN
      IF v_old.status IN ('rejected', 'revoked') AND v_old.decided_at < now() - interval '30 days' THEN
        DELETE FROM public.ca_relationships WHERE id = v_old.id;
      ELSE
        v_target := NULL;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.ca_relationships
    (ca_company_id, client_company_id, client_label, requested_email, requested_by, ca_display_name, status)
  VALUES
    (v_co, v_target, v_label, v_email, v_uid,
     (SELECT c.name FROM public.companies c WHERE c.id = v_co), 'pending');
END;
$$;

-- Client owner/admin accepts or rejects a pending request.
CREATE FUNCTION public.respond_ca_link(p_link_id uuid, p_accept boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL OR v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can answer an access request' USING ERRCODE = '42501';
  END IF;
  UPDATE public.ca_relationships r
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
         decided_at = now(), decided_by = v_uid
   WHERE r.id = p_link_id AND r.client_company_id = v_co AND r.status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending request to answer' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

-- Client owner/admin revokes an accepted link or a pending request. The row
-- is kept as the record that starts the cool-down.
CREATE FUNCTION public.revoke_ca_link(p_link_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL OR v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can revoke access' USING ERRCODE = '42501';
  END IF;
  UPDATE public.ca_relationships r
     SET status = 'revoked', decided_at = now(), decided_by = v_uid
   WHERE r.id = p_link_id AND r.client_company_id = v_co AND r.status IN ('pending', 'accepted');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No access to revoke' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

-- CA owner/admin removes one of its own links. A declined or revoked link
-- stays until its cool-down ends, so removing it cannot reset the cool-down.
-- Returns the number of rows removed (0 or 1).
CREATE FUNCTION public.remove_ca_link(p_link_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
  v_n integer;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL OR v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can remove a client' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.ca_relationships r
   WHERE r.id = p_link_id AND r.ca_company_id = v_co
     AND (r.status IN ('pending', 'accepted') OR r.decided_at < now() - interval '30 days');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- The CA's own links. client_company_id only for accepted links.
CREATE FUNCTION public.list_ca_links()
RETURNS TABLE (id uuid, client_label text, requested_email text, status text,
               added_at timestamptz, decided_at timestamptz, client_company_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.client_label, r.requested_email, r.status, r.added_at, r.decided_at,
         CASE WHEN r.status = 'accepted' THEN r.client_company_id END
    FROM public.ca_relationships r
   WHERE r.ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
   ORDER BY r.added_at DESC
$$;

-- Requests and active CAs for the caller's company (owner/admin only).
CREATE FUNCTION public.list_incoming_ca_links()
RETURNS TABLE (id uuid, ca_display_name text, status text,
               added_at timestamptz, decided_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.ca_display_name, r.status, r.added_at, r.decided_at
    FROM public.ca_relationships r
    JOIN public.user_profiles p ON p.id = auth.uid()
   WHERE r.client_company_id = p.company_id
     AND p.role IN ('owner', 'admin')
     AND r.status IN ('pending', 'accepted')
   ORDER BY r.added_at DESC
$$;

REVOKE ALL ON FUNCTION public.ca_accepted_client_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_ca_link(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_ca_link(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_ca_link(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_ca_link(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_ca_links() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_incoming_ca_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ca_accepted_client_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_ca_link(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_ca_link(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_ca_link(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_ca_link(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_ca_links() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_incoming_ca_links() TO authenticated;

-- ---------------------------------------------------------------------------
-- CA read policies: accepted links only, TO authenticated
-- (ca_can_read_client_companies and ca_can_read_client_shipments were {public}).
-- ---------------------------------------------------------------------------
DROP POLICY "ca_can_read_client_companies" ON public.companies;
CREATE POLICY "ca_can_read_client_companies" ON public.companies
  FOR SELECT TO authenticated
  USING (id IN (SELECT public.ca_accepted_client_ids()));

DROP POLICY "ca_can_read_client_shipments" ON public.shipments;
CREATE POLICY "ca_can_read_client_shipments" ON public.shipments
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_accepted_client_ids()));

DROP POLICY invoices_ca_read ON public.invoices;
CREATE POLICY invoices_ca_read ON public.invoices
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_accepted_client_ids()));

DROP POLICY invoice_lines_ca_read ON public.invoice_line_items;
CREATE POLICY invoice_lines_ca_read ON public.invoice_line_items
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_accepted_client_ids()));

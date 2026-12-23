-- Client spending and visits count closed fiches only.
--
-- client_stats and client_ratings read every fiche whose time had passed, so a
-- cancelled booking, a request never approved and an appointment never closed
-- all counted as visits and as money spent. Every read of fiches in the two
-- views now asks for status = 'completed'; columns and formulas stay the same.

create or replace view public.client_stats with (security_invoker = true) as
 WITH past_fiches AS (
         SELECT f.id, f.client_id, f.salon_id, f.datetime,
            COALESCE(f.total_override,
              COALESCE((SELECT sum(fs.final_price) FROM fiche_services fs WHERE fs.fiche_id = f.id), 0::numeric)
            + COALESCE((SELECT sum(fp.final_price) FROM fiche_products fp WHERE fp.fiche_id = f.id), 0::numeric)) AS total
           FROM fiches f
          WHERE f.status = 'completed' AND f.client_id IS NOT NULL AND f.datetime IS NOT NULL AND f.datetime <= now()
        ), agg AS (
         SELECT past_fiches.client_id, past_fiches.salon_id,
            sum(past_fiches.total) AS total_spent,
            count(*)::integer AS visit_count,
            min(past_fiches.datetime) AS first_visit,
            max(past_fiches.datetime) AS last_visit
           FROM past_fiches
          GROUP BY past_fiches.client_id, past_fiches.salon_id
        ), service_counts AS (
         SELECT f.client_id, fs.service_id, max(fs.name) AS service_name, count(*) AS cnt
           FROM fiches f JOIN fiche_services fs ON fs.fiche_id = f.id
          WHERE f.status = 'completed' AND f.client_id IS NOT NULL AND f.datetime IS NOT NULL AND f.datetime <= now() AND fs.service_id IS NOT NULL
          GROUP BY f.client_id, fs.service_id
        ), top_service AS (
         SELECT DISTINCT ON (service_counts.client_id) service_counts.client_id,
            service_counts.service_id AS top_service_id, service_counts.service_name AS top_service_name
           FROM service_counts
          ORDER BY service_counts.client_id, service_counts.cnt DESC, service_counts.service_name
        ), operator_counts AS (
         SELECT f.client_id, fs.operator_id, (o."firstName" || ' '::text) || o."lastName" AS operator_name, count(*) AS cnt
           FROM fiches f JOIN fiche_services fs ON fs.fiche_id = f.id JOIN operators o ON o.id = fs.operator_id
          WHERE f.status = 'completed' AND f.client_id IS NOT NULL AND f.datetime IS NOT NULL AND f.datetime <= now() AND fs.operator_id IS NOT NULL
          GROUP BY f.client_id, fs.operator_id, o."firstName", o."lastName"
        ), top_operator AS (
         SELECT DISTINCT ON (operator_counts.client_id) operator_counts.client_id,
            operator_counts.operator_id AS top_operator_id, operator_counts.operator_name AS top_operator_name
           FROM operator_counts
          ORDER BY operator_counts.client_id, operator_counts.cnt DESC, operator_counts.operator_name
        )
 SELECT a.client_id, a.salon_id, a.total_spent, a.visit_count, a.first_visit, a.last_visit,
        CASE WHEN a.visit_count > 0 THEN a.total_spent / a.visit_count::numeric ELSE 0::numeric END AS avg_ticket,
        ts.top_service_id, ts.top_service_name, too.top_operator_id, too.top_operator_name
   FROM agg a
     LEFT JOIN top_service ts ON ts.client_id = a.client_id
     LEFT JOIN top_operator too ON too.client_id = a.client_id;

create or replace view public.client_ratings with (security_invoker = true) as
 WITH window_fiches AS (
         SELECT f.id, f.client_id, f.salon_id,
            COALESCE(f.total_override,
              COALESCE((SELECT sum(fs.final_price) FROM fiche_services fs WHERE fs.fiche_id = f.id), 0::numeric)
            + COALESCE((SELECT sum(fp.final_price) FROM fiche_products fp WHERE fp.fiche_id = f.id), 0::numeric)) AS total
           FROM fiches f
          WHERE f.status = 'completed' AND f.datetime >= (now() - '1 year'::interval) AND f.client_id IS NOT NULL
        ), per_client AS (
         SELECT window_fiches.client_id, window_fiches.salon_id,
            sum(window_fiches.total) AS total_spent, count(*)::integer AS visit_count
           FROM window_fiches
          GROUP BY window_fiches.client_id, window_fiches.salon_id
        )
 SELECT client_id, salon_id, total_spent, visit_count,
    ntile(5) OVER (PARTITION BY salon_id ORDER BY total_spent) AS spend_stars,
    ntile(5) OVER (PARTITION BY salon_id ORDER BY visit_count) AS visit_stars
   FROM per_client;

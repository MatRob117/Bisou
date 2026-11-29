# Calendrier Câlin

Calendrier de l'Avent à offrir, auto-hébergé : 24 cases (mot doux, photo, vidéo, vocal, musique, bon pour, énigme, carte cadeau) qui s'ouvrent une par jour.

- **Page publique** : `/c/<lien>` — la personne ouvre les cases, sans compte. Le contenu d'une case n'est envoyé qu'à partir de son jour et de son heure (heure de Paris), et la réponse des énigmes reste sur le serveur.
- **Espace créateur** : `/<ADMIN_PATH>` — adresse secrète + mot de passe. Rien dans la partie publique n'y fait référence.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `SUPABASE_URL` | URL du projet Supabase |
| `SUPABASE_SERVICE_KEY` | Clé `service_role` (secrète, côté serveur uniquement) |
| `ADMIN_PATH` | Chemin secret de l'espace créateur (8 caractères min.) |
| `ADMIN_PASSWORD` | Mot de passe de l'espace créateur (8 caractères min.) |
| `SESSION_SECRET` | Clé de signature des sessions |
| `TZ_CAL` | Fuseau des ouvertures (défaut `Europe/Paris`) |

## Base de données

Exécuter `supabase/schema.sql` dans le projet Supabase (tables `calendars`, `reactions` et bucket privé `media`).

## Lancer

Aucune dépendance : `node server.js` (Node 20+). Sur Render : service web Node, build `true`, start `node server.js`.

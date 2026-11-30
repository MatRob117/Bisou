# Calendrier Câlin

Calendrier de l'Avent à offrir, auto-hébergé : 24 cases (mot doux, photo, vidéo, vocal, musique, bon pour, énigme, carte cadeau) qui s'ouvrent une par jour.

- **Page publique** : `/c/<lien>` — la personne ouvre les cases, sans compte. Le contenu (et les médias) d'une case n'est servi qu'à partir de son jour et de son heure (heure de Paris) ; la réponse des énigmes reste sur le serveur.
- **Espace créateur** : `/<ADMIN_PATH>` — comptes e-mail + mot de passe. Rien dans la partie publique n'y fait référence.
- **Administration** (comptes admin) : création, désactivation, réinitialisation, promotion et suppression de comptes ; tous les calendriers (modification, transfert) ; journal des 500 dernières actions ; ouverture ou fermeture des inscriptions.

## Données

Tout est enregistré dans un dépôt GitHub privé (`DATA_REPO`) :

```
users.json            comptes (mots de passe hachés scrypt)
settings.json         réglages (inscriptions)
index.json            index des calendriers
calendars/<id>.json   contenu de chaque calendrier
reactions/<id>.json   réponses reçues
media/<id>/...        photos, vidéos, vocaux
log.json              journal des modifications
```

Sans `GITHUB_TOKEN` (en local), les données vont dans `./data`.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `GITHUB_TOKEN` | Jeton GitHub (fine-grained) avec accès *Contents : Read and write* au dépôt de données |
| `DATA_REPO` | Dépôt de données, ex. `MatRob117/Bisou-data` |
| `ADMIN_PATH` | Chemin secret de l'espace créateur (8 caractères min.) |
| `ADMIN_EMAIL` | E-mail du compte admin créé au premier démarrage |
| `ADMIN_PASSWORD` | Mot de passe provisoire de ce compte (à changer à la première connexion) |
| `SESSION_SECRET` | Clé de signature des sessions (32 caractères min.) |
| `TZ_CAL` | Fuseau des ouvertures (défaut `Europe/Paris`) |

## Lancer

Aucune dépendance : `node server.js` (Node 20+).

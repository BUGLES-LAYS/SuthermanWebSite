# Sutherman Lawyer : étape 1 (socle)
1. Supabase : SQL Editor, exécuter supabase/migrations/001_socle.sql.
2. Créer .env à partir de .env.example (clé service_role : uniquement sur le serveur). BASE_URL = adresse exacte du site.
3. Bot-Hosting (Node 20+) : envoyer les fichiers, `npm install`, puis `node --env-file=.env server.js`
   (ou `npm start` si les variables sont définies dans le panel). Discord : créer une application sur https://discord.com/developers/applications et ajouter le redirect BASE_URL/auth/discord/return.
4. CEO : mettre son identifiant Discord dans CEO_DISCORD_ID avant sa première connexion.

## Test
Se connecter, créer 4 personnages (le formulaire disparaît), en supprimer un, se déconnecter.

## Fait
Connexion Discord, sessions, personnages (création, liste, suppression par archivage), tables des grades et permissions, journal (connexion, personnages).
## Pas encore fait
Modification et sélection du personnage actif, site public complet, espaces client/employé/direction, correspondance confidentielle, finances, notifications.

## Étape 2 : correspondance confidentielle
Exécuter supabase/migrations/002_confidentiel.sql, puis ouvrir /confidentiel.html. `npm test` vérifie le cloisonnement.
Accès direction : CEO, ou grade ayant view_confidential_messages (à attribuer en SQL pour l’instant).
Pas encore : aperçu des fichiers, recherche, notifications, analyse antivirus, RLS par utilisateur.

## Étape 3 : direction
Exécuter supabase/migrations/003_grades.sql, puis ouvrir /direction.html (CEO, ou manage_employees / manage_roles).
Pas encore : tableau de bord, activité par employé, affectation de dossiers.

## Étape 4 : dossiers
Exécuter supabase/migrations/004_dossiers.sql, puis ouvrir /dossiers.html.
Le CEO voit tout, un employé les dossiers où il est affecté, un client ceux de ses personnages.
Pas encore : documents, tâches, rendez-vous, recherche, retrait d'un collaborateur, changement de responsable.

## Étape 5 : documents
Exécuter supabase/migrations/005_documents.sql. Un employé doit avoir manage_documents pour déposer.
Pas encore : aperçu, catégories, suppression, partage après coup.

## Étape 6 : rendez-vous et messagerie
Exécuter supabase/migrations/006_cabinet.sql. Permissions employé : manage_appointments (agenda), view_clients (messages).
Pas encore : pièces jointes, messagerie interne, calendrier.

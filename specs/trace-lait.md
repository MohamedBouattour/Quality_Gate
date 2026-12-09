1
PLATEFORME DE COLLECTE DU LAIT
Démarche de cadrage, de conception et de développement
Novembre 2026
2
2
AGENDA

1. Synthèse et planning
2. Ateliers préparatoires
3. Questions à trancher
4. Dossier technique et recommandations au
   développeur
5. Sprints, gouvernance et prochaines étapes
   3
   1
   SYNTHÈSE ET PLANNING
   4
   SYNTHÈSE EXÉCUTIVE
   Avant la première ligne de code, trois ateliers avec le client et sa DSI début décembre, puis un dossier technique est remis le 22 décembre, pour relecture et
   validation . Les 10 semaines de sprints démarrent ensuite, avec un développement à partir de ce dossier.
   Où en est le
   projet
   • Planning des sprints défini sur 10 semaines
   • Dossier hébergeur formalisé : architecture, dimensionnement par palier, sécurité, réseau, sauvegarde, label G-Cloud
   • Développeur full-stack senior recruté ;
   • Modèle de données déjà bien avancé, sera présenté durant l'atelier 2
   Ce qui reste à
   trancher
   • Le périmètre exact de la version 1 et sa priorisation
   • Les briques manquantes : identification numérique (KYC) du producteur par QR code, application mobile ou web
   adaptatif
   • Les choix techniques : traitements, sécurité, modalités de test et d'acceptation au fil des sprints
   Le principe
   • Chaque décision structurante est prise une fois, par les bonnes personnes, et écrite avant d'être codée
   • Aucun code avant le gel du dossier technique ; ensuite, tout le développement se fait à partir de ce dossier
   5
   LES ATELIERS DEVRONT EXPLORER LES AXES SUIVANTS
   2
   Architecture technique
   3
   Modèle de données
   4
   Catalogue de services
   Alertes et notifications
   6
   Intégrations et échanges (EDI, API)
   7
   Sécurité et protection des données
   8
   Gestion des utilisateurs et des accès
   9
   Écrans web
   10 Observabilité
   1 5 Écrans mobiles
   6
   ARCHITECTURE : SITE NOMINAL ET SITE DE REPLI
   DGPA, CRDA
   via le RNIA
   Collecteurs
   PWA, 3G/4G
   Centres, usines
   web adaptatif
   Partenaires
   EDI; API, TLS mutuel
   Équipe projet
   administration
   RNIA
   réseau de l'État
   Internet · 2 opérateurs
   50 Mbit/s garantis, extensibles à 1 Gbit/s · anti-DDoS amont
   VPN IPsec
   accès au bastion
   Site nominal · Tunisie Tier III · label G-Cloud (ANCS) Site de repli · Tunisie Tier III
   Zone exposée
   Anti-DDoS WAF Répartiteur HA
   Production · active
   Serveurs applicatifs × 2 · zones A et B
   API, front, tâches planifiées, Keycloak · 4 vCPU / 8 Go chacun
   PostgreSQL primaire
   zone A · 4 vCPU / 16 Go
   PostgreSQL secours
   zone B · synchrone
   Stockage objet S3
   versionné, WORM
   Bastion
   MFA, sessions enregistrées
   Supervision
   SIEM, SOC 24/7
   Sauvegardes
   PITR, 35 jours
   Staging · pré-production
   iso-production, sans HA · 4 vCPU / 12 Go
   Test · intégration
   données fictives uniquement · 2 vCPU / 8 Go
   Zone exposée
   WAF, répartiteur
   Production · en veille
   Capacité applicative réservée
   démarrée en cas de bascule (< 4 h)
   Réplica PostgreSQL · objets S3
   base asynchrone (< 5 min), objets
   répliqués
   Sauvegardes WORM
   copie immuable, règle 3-2-1
   Staging et test
   non répliqués, redéployables à la demande
   Bascule du trafic vers le site de repli en cas de sinistre (DNS) Liaison inter-sites dédiée et chiffrée ≥ 1 Gbit/s : réplication de la base, des objets et des sauvegardes
   WIP
   7
   LES BRIQUES DU PORTAIL SE PARLENT PAR API ET PAR ÉVÉNEMENTS ET SE
   BRANCHENT À DES OUTILS REMPLAÇABLES
   Chaque outil spécifique (en pointillés) est relié par un standard : le changer ne touche pas aux briques métier.
   Architecture technique
   WIP
   8
   LA DÉMARCHE EN QUATRE TEMPS
   1 Valider
   l'hébergement
   CONTENU
   Atelier 1 avec DGPA et la DSI,
   revue et validation du dossier
   envoyé fin novembre
   Presentation approche de
   conception et de développement
   RÉSULTAT
   Dossier hébergeur validé,
   consultation de l'hébergeur
   lancée
   J1 · 3 déc.
   2 Finaliser
   les besoins
   CONTENU
   Atelier 2 : modèle de données,
   besoins fonctionnels, briques
   manquantes.
   Atelier 3 : traitements, sécurité,
   tests, exploitation
   RÉSULTAT
   Périmètre figé, décisions
   d'architecture prises, questions
   ouvertes fermées
   J2 · 06 janv.
   3 Formaliser
   la conception
   CONTENU
   Dossier technique, à produire
   avant le 08 janvier ;
   relecture ;
   comité de validation
   RÉSULTAT
   Dossier technique v1.0 validé et
   gelé, backlog du sprint 1 prêt
   J3 · 11 janv.
   4 Développer
   et tester
   CONTENU
   5 sprints de 2 semaines , recette
   à chaque fin de sprint, recette
   finale
   RÉSULTAT
   Version 1 acceptée, prête pour le
   pilote
   J9 · 26 mars
   9
   PLANNING ET JALONS
   Étape Décembre 2026 Janvier 2027 Février 2027 Mars 2027
   Congés Atelier 1 · Hébergeur (J1) 3 déc.
   Atelier 2 · Données et besoins 9 déc. 14 déc
   Atelier 3 · Technique (J2) 22 déc. 06 jan.
   Dossier technique 08 jan.
   Relecture du dossier 08 - 11 jan..
   Comité de validation (J3) 11 Jan.
   Sprint 1 · Socle, KYC, QR 12 janv. 27 jan. S1
   Sprint 2 · Collecte à la ferme 1 Fev. – 12 févr. S2
   Sprint 3 · Centre et logistique 15 fév. – 27 févr. S3
   Sprint 4 · Contrôles et prime 1er Mars.- 12 mars S4
   Sprint 5 · Mise en service (J9) 15 mar. 26 mars S5
   Le jalon J3, gel du dossier technique, sépare la conception du développement : rien n'est codé avant, rien n'est changé après sans demande de changement. Dates
   proposées, à confirmer avec la DGPA et la DSI.
   10
   JALONS ET CRITÈRES DE PASSAGE
   Jalon Date Critère de passage
   J1 Dossier hébergeur validé 3 décembre Version 1.1 validée par la DSI à l'atelier 1 ; consultation de l'hébergeur lancée
   J2 Besoins figés 06 janvier Modèle de données validé ; questions des 10 axes répondues ou attribuées (responsable et
   date)
   Remise du dossier technique 08 janvier Dossier technique envoyé aux relecteurs
   J3 Go développement 11 Janvier Dossier technique v1.0 gelé par le comité de validation ; backlog du sprint 1 prêt
   J4 à J8 Fins de sprint
   développeement
   Tous les 15 jours,
   du 12 janv. au 12
   mars
   Procès-verbal signé : 0 anomalie bloquante, 0 majeure
   J9 Recette finale 26 mars Version 1 acceptée, déployée en production, prête pour le pilote
   11
   2
   ATELIERS PRÉPARATOIRES
   12
   TROIS ATELIERS ( 5 séances ) EN 1 MOIS
   Chaque atelier est préparé par l'envoi des documents une semaine avant et conclu par un compte rendu des décisions validé sous 48 h. Ce qui peut se
   traiter par écrit ne prend pas de temps d'atelier : les séances servent à trancher.
   Atelier Date Durée Participants Livrable
   Atelier 1 - Validation du
   dossier hébergeur Avant 3 déc. 3 h
   Décideur et chef de projet DGPA, DSI
   (architecte, RSSI, réseau), équipe projet,
   développeur
   Dossier hébergeur v1.1 validé ; feu vert pour
   consulter l'hébergeur
   Atelier 2 - Modèle de données
   et besoins fonctionnels
   09 déc
   14 déc.
   3 h
   3 h
   DGPA métier, un CRDA, un centre de
   collecte, un industriel, DSI (données), équipe
   projet, développeur
   Modèle de données validé ; périmètre V1
   figé ; décisions sur KYC, QR code et canaux
   d'accès
   Atelier 3 - Traitements,
   sécurité, tests et exploitation
   22 déc.
   6 Jan.
   3 h
   3 h
   DSI (architecte, RSSI), chef de projet DGPA,
   équipe projet, développeur
   Décisions techniques ; stratégie de test et
   d'acceptation validée
   Pas d'atelier pour valider le dossier technique : il est remis le 08 Janvier 27 relu et validé par un comité de 1 h 30 le 11 janvier, qui arbitre les derniers points et décide
   le lancement des sprints. Le développeur participe aux trois ateliers.
   13
   CONTENU DES TROIS ATELIERS
   Atelier 1 · 3 déc. · 3 h
   Valider le dossier hébergeur
   Objectif
   Obtenir l'accord de la DSI sur l'architecture, le
   dimensionnement par palier et les exigences
   adressées à l'hébergeur, avant de le consulter.
   Ordre du jour
   • Réponses aux questions écrites de la DSI
   • Rappel du périmètre : 224 centres, 50
   industriels, 80 000 producteurs sans compte
   • Arbitrages : architecture, dimensionnement,
   sauvegarde et PRA, réseau, sécurité, niveaux
   de service, label G-Cloud
   • Validation de la version 1.1 et calendrier de
   mise à disposition
   Entrées
   Dossier hébergeur (envoyé le xx nov.),
   dimensionnement initial
   Atelier 2 - 09 déc; 14 déc 3 h
   Données et besoins fonctionnels
   Objectif
   Valider le modèle de données, figer le périmètre
   de la V1 et concevoir les briques absentes du
   MVP.
   Ordre du jour
   • modèle de données : entités, identifiants,
   référentiels, historisation, données
   personnelles ; reprise de l'existant
   • besoins : parcours par acteur, priorisation,
   KYC et QR code, canaux d'accès, SMS, règles
   de gestion, tableaux de bord
   Entrées
   Modèle de données, MVP, revue d'architecture,
   questions des axes 1 à 5 et 8
   Atelier 3 · 22 déc. 6 jan.· 3 h
   Technique, sécurité et tests
   Objectif
   Prendre les décisions techniques et fixer
   comment chaque sprint sera testé et accepté.
   Ordre du jour
   • Traitements et calculs ; hors ligne et
   synchronisation
   • Intégrations : SMS, industriels, banques,
   interopérabilité
   • Habilitations, sécurité et journal d'audit
   • Stratégie de test et critères d'acceptation ;
   environnements, déploiement, exploitation
   Entrées
   Comptes rendus des ateliers 1 et 2, questions
   des axes 5 à 7, 9 et 10, questions du
   développeur
   14
   3
   LES QUESTIONS À TRANCHER
   15
   DIX AXES, UNE SOIXANTAINE DE QUESTIONS
   Chaque question repart des ateliers avec une réponse écrite, ou un responsable et une date. La colonne « Piste » des pages suivantes donne la
   recommandation de départ, à confirmer en atelier.
   1
   Périmètre et priorités
   5 questions
   Atelier 2
   2
   Identification et KYC du
   producteur (QR code)
   10 questions
   Atelier 2
   3
   Canaux d'accès :
   application ou web
   7 questions
   Ateliers 2 et 3
   4
   Modèle de données et
   référentiels
   6 questions
   Atelier 2
   5
   Traitements et règles de
   gestion
   8 questions
   Ateliers 2 et 3
   6
   Intégrations
   5 questions
   Atelier 3
   7
   Sécurité et conformité
   7 questions
   Atelier 3
   8
   Tableaux de bord et
   reporting
   3 questions
   Atelier 2
   9
   Tests et acceptation au
   fil des sprints
   7 questions
   Atelier 3
   10
   Exploitation,
   déploiement et transfert
   5 questions
   Ateliers 1 et 3
   16
   QUESTIONS : PÉRIMÈTRE ET REPORTING
   N° Question Piste
   Axe 1 - Périmètre et priorités · atelier 2
   Q1.1 Quelles fonctionnalités du MVP sont indispensables au pilote, lesquelles peuvent
   attendre ?
   Classer chaque fonctionnalité : indispensable, importante,
   souhaitable, hors V1
   Q1.2 Quel périmètre pour le pilote : quels gouvernorats, centres et industriels ? 1 à 2 gouvernorats, ~20 centres, les industriels qu'ils livrent
   Q1.3 Les modules exploitations et troupeaux entrent-ils en V1 ? Version minimale : localisation de l'exploitation et effectif laitier daté
   Q1.4 Le dossier de subvention et l'observatoire sont-ils dans la V1 du pilote ?
   Calcul de la prime en V1 ; dossier complet et observatoire en V2 si
   le délai l'impose
   Q1.5 Qui est le responsable métier (product owner) qui arbitre les priorités pendant les
   sprints ? Un référent DGPA unique, disponible 2 demi-journées par semaine
   Axe 8 - Tableaux de bord et reporting · atelier 2
   Q8.1 Quels indicateurs pour chaque acteur (DGPA, CRDA, centre, industriel) ? 5 à 8 indicateurs par acteur, définis par une formule
   Q8.2 Quelle fréquence de mise à jour ? Temps réel pour les opérations, quotidien pour les synthèses
   Q8.3 Quels exports et quelles données ouvertes ? Excel et CSV ; données ouvertes agrégées en V2
   17
   QUESTIONS : IDENTIFICATION ET KYC DU PRODUCTEUR
   N° Question Piste
   Axe 2 - Identification et KYC du producteur avec QR code · atelier 2
   Q2.1 Qui enrôle le producteur : le centre, le CRDA, un agent dédié ? Le centre enrôle, le CRDA valide
   Q2.2 Quelles pièces et données exige-t-on : CIN, téléphone, RIB, photo ? CIN et téléphone obligatoires ; RIB si paiement par virement
   Q2.3 Comment vérifie-t-on l'identité : contrôle visuel, photo de la CIN, registre national ? Photo de la CIN à l'enrôlement ; registre national à étudier en V2
   Q2.4 Que contient le QR code ? Un identifiant national signé, sans donnée personnelle en clair
   Q2.5 Sur quel support et qui l'imprime : carte plastifiée, autocollant sur bidon ? Carte plastifiée imprimée par le centre depuis la plateforme
   Q2.6 Que se passe-t-il en cas de perte, de vol ou de QR illisible ? Révocation et réédition ; recherche manuelle par nom ou identifiant
   en secours
   Q2.7 Un producteur peut-il livrer à plusieurs centres ou changer de centre ? Identifiant national unique, rattachement daté au centre
   Q2.8 Quelle règle contre les doublons ? CIN unique au niveau national, contrôle à l'enrôlement
   Q2.9 Comment informer le producteur et recueillir son consentement (loi n° 2004-63) ? Mention d'information remise à l'enrôlement, signature sur la fiche
   Q2.10 Que fait-on pour les producteurs sans téléphone ou avec un téléphone partagé ? Numéro d'un proche déclaré, ou reçu papier à la demande
   18
   QUESTIONS : CANAUX D'ACCÈS, APPLICATION OU WEB
   N° Question Piste
   Axe 3 - Canaux d'accès : application mobile ou web adaptatif · ateliers 2 et 3
   Q3.1 Faut-il une application mobile pour le producteur ? Non en V1 : SMS à chaque livraison et récapitulatif mensuel par
   SMS ; à réexaminer après le pilote
   Q3.2 Quelle part des producteurs a un smartphone, et pour quel usage réel (historique,
   paiements) ? Mesurer pendant l'enrôlement du pilote avant toute décision
   Q3.3 Collecteur : application web installable (PWA) ou application Android native ? PWA si terminaux Android récents et pas d'impression ; native si
   impression de ticket ou longues périodes hors ligne
   Q3.4 Combien de temps un collecteur peut-il rester hors ligne, et combien de livraisons
   stocke-t-il ? Hypothèse : une tournée complète, 24 h au plus
   Q3.5 Les terminaux des collecteurs sont-ils fournis ou personnels ? Qui les gère ?
   Terminaux fournis et gérés à distance (MDM), pour révoquer un
   appareil perdu
   Q3.6 Centres, industriels, CRDA, DGPA : le web adaptatif suffit-il ? Quels navigateurs et
   quelle connectivité ?
   Oui, web adaptatif ; versions récentes de Chrome, Edge et Firefox
   Q3.7 Faut-il imprimer un reçu papier à la ferme ? Non par défaut, le SMS fait foi
   19
   QUESTIONS : MODÈLE DE DONNÉES ET RÉFÉRENTIELS
   N° Question Piste
   Axe 4 - Modèle de données et référentiels · atelier 2
   Q4.1 Le modèle couvre-t-il tous les cas réels, y compris refus, corrections, changements
   de centre ? Dérouler trois cas concrets en séance
   Q4.2 Quelle est la source officielle de chaque référentiel (centres, unités, gouvernorats,
   motifs de rejet, normes qualité) et qui la tient à jour ? DGPA propriétaire des référentiels, mise à jour dans la plateforme
   Q4.3 Quelles données doivent être historisées ? Producteurs, rattachements, séances, réceptions, paramètres
   Q4.4 Quelles durées de conservation et quelles règles d'archivage et de purge ? Pièces comptables : durée légale à confirmer ; données
   personnelles : purge après sortie du producteur
   Q4.5 Quelles données existantes reprend-on, de quelle source et dans quel état ? Liste des producteurs par centre et historique mensuel, au gabarit
   Excel du MVP
   Q4.6 Quels champs sont sensibles et chiffrés ? CIN, téléphone, RIB
   20
   QUESTIONS : TRAITEMENTS ET RÈGLES DE GESTION
   N° Question Piste
   Axe 5 - Traitements et règles de gestion · ateliers 2 et 3
   Q5.1 Quels contrôles bloquent la saisie, lesquels ne font qu'avertir ? Reprendre les contrôles du MVP et les classer un à un
   Q5.2 Quelles tolérances de rapprochement centre usine, et qui traite les écarts, dans
   quel délai ?
   Reprendre les seuils du MVP ; le CRDA traite sous 48 h
   Q5.3 Quelles alertes en V1, envoyées à qui et par quel canal ? 5 à 6 alertes prioritaires, écran et e-mail
   Q5.4 Calendrier des validations mensuelles : qui valide, quand, qui peut rouvrir ? CRDA avant le 5 du mois, DGPA avant le 10
   Q5.5 Calcul de la prime : assiette, arrondis, rejets et corrections tardives ? Litres acceptés à l'usine × 0,115 DT, arrondi au millime
   Q5.6 Quelle heure fait foi : saisie sur le terminal ou réception par le serveur ? Les deux sont conservées ; l'heure serveur fait foi pour l'audit
   Q5.7 Comment traiter un conflit de synchronisation (même livraison saisie deux fois) ? Identifiant unique généré sur le terminal, synchronisation
   idempotente
   Q5.8 Qui peut corriger quoi, jusqu'à quand, avec quel motif ? Correction motivée jusqu'à la validation mensuelle, puis réouverture
   par le CRDA
   21
   QUESTIONS : INTÉGRATIONS ET EXPLOITATION
   N° Question Piste
   Axe 6 - Intégrations · atelier 3
   Q6.1 Quel opérateur SMS, quel contrat, quel nom d'expéditeur, qui paie ? Consultation des opérateurs lancée dès l'atelier 3
   Q6.2 Quel texte de SMS, en quelle langue ? Arabe et français, moins de 160 caractères
   Q6.3 Quels industriels ont un système capable d'envoyer leurs réceptions ? Saisie web pour tous en V1, API pour les volontaires en V2
   Q6.4 Les paiements aux producteurs et aux banques sont-ils dans la V1 ? Registre des paiements en V1, pas d'intégration bancaire
   Q6.5 Faut-il se raccorder dès la V1 à la plateforme nationale d'interopérabilité ? Raccordement réseau oui, échanges de données en V2
   Axe 10 - Exploitation, déploiement et transfert · ateliers 1 et 3
   Q10.1 À quelles dates l'hébergeur ( cloud WB) met-il à disposition la recette et la
   production ? Recette avant le sprint 2, production avant le sprint 5
   Q10.2 Où est le dépôt de code et à qui appartient le code ? Dépôt au nom du Ministère dès le premier jour
   Q10.3 Qui déploie en production et selon quelle procédure ? Chaîne automatisée, mise en production validée par la DSI
   Q10.4 Qui assure le support après la mise en service ? Niveau 1 : ? , niveau 2 développeur et DSI
   Q10.5 Formation des utilisateurs et transfert à la DSI : quand et comment ? Guides par profil et formation des formateurs au sprint 5
   22
   QUESTIONS : SÉCURITÉ ET CONFORMITÉ
   N° Question Piste
   Axe 7 - Sécurité et conformité · atelier 3
   Q7.1 Qui crée et désactive les comptes, et selon quelle procédure ? DGPA pour les CRDA , pour les centres et industriels
   Q7.2 Quelle matrice rôles × actions × périmètre ? À produire en atelier 3 à partir des six rôles du MVP
   Q7.3 Pour qui l'authentification forte (MFA) est-elle obligatoire ? DGPA, CRDA, administrateurs
   Q7.4 Que trace le journal d'audit, combien de temps, qui le consulte ? Toutes les écritures et consultations de données personnelles ; 1
   an en ligne
   Q7.5 Quelles formalités préalables : déclaration à l'instance de protection des données,
   audit de sécurité réglementaire ? Lancer la déclaration dès le cadrage
   Q7.6 Que fait-on quand un terminal de collecteur est perdu ? Révocation de la session à distance, données locales chiffrées
   Q7.7 Test d'intrusion avant la mise en service pilote : par qui ? Prestataire indépendant, sprint 5
   23
   QUESTIONS : TESTS ET ACCEPTATION
   N° Question Piste
   Axe 9 - Tests et acceptation au fil des sprints · atelier 3
   Q9.1 Qui recette côté client, avec quelle disponibilité ?
   Un recetteur par profil (DGPA, CRDA, centre, industriel), une demijournée par fin de sprint
   Q9.2 Comment rédige-t-on les critères d'acceptation ? Scénarios sur chaque fonctionnalité
   Q9.3 Quel niveau de tests automatisés exige-t-on ? Tests unitaires sur les règles de gestion, tests de bout en bout sur
   les parcours principaux
   Q9.4 Quelle classification des anomalies et quelle règle d'acceptation d'un sprint ? Bloquante, majeure, mineure ; sprint accepté avec 0 bloquante et 0
   majeure
   Q9.5 Quelles données de test ? Jeux fictifs générés, jamais de données réelles hors production
   Q9.6 Quand tester la charge, la sécurité et les conditions terrain (réseau faible) ? Terrain dès le sprint 2 ; charge et sécurité au sprint 5
   Q9.7 Qui signe le procès-verbal de fin de sprint et de recette finale ? Le product owner DGPA, avec avis de la DSI
   24
   QUESTIONS À INSTRUIRE AVEC LE DÉVELOPPEUR
   Deux séances de travail internes, avant les ateliers 2 et 3 : le développeur arrive avec ses questions et des propositions argumentées, pas avec du code.
   Ses réponses deviennent des décisions écrites dans le dossier technique.
   Architecture et choix techniques
   • Le socle proposé (NestJS, PostgreSQL,
   Keycloak, conteneurs) lui convient-il ?
   • Monolithe modulaire ou micro-services pour la V1
   ?
   • Découpage en modules métier ; files de tâches
   dans PostgreSQL
   • API décrite en OpenAPI avant le code ?
   Application collecteur et hors ligne
   • PWA ou native : risques pour le scan QR et le
   stockage local chiffré ?
   • Quelle synchronisation idempotente ?
   • Quels tests de terrain (réseau coupé,
   redémarrage, batterie) ?
   Données
   • Traduction du modèle en schéma : index,
   contraintes
   • Migrations du schéma d'un sprint à l'autre
   • Jeux fictifs réalistes (224 centres, 84 000
   producteurs)
   • Reprise de l'existant : comment, quel sprint ?
   Qualité, tests et livraison
   • Couverture de tests sur les règles de gestion
   • Chaîne d'intégration et de déploiement continus
   • Définition de « terminé »
   • Usage de IA: règles, relecture, fichier de
   consignes
   Charge et risques
   • Le périmètre figé à l'atelier 2 tient-il dans 5 sprints
   ?
   • Quelles fonctionnalités risquées méritent une
   courte expérimentation ?
   • De quoi a-t-il besoin du client, et à quelle date ?
   Livrable
   Une liste de questions et de propositions
   argumentées, envoyée avant chaque atelier, puis
   les décisions d'architecture consignées en une
   page chacune.
   25
   4
   DOSSIER TECHNIQUE ET RECOMMANDATIONS
   26
   LE DOSSIER TECHNIQUE DE CONCEPTION
   Seule référence du développement , ce qui n'y figure pas n'est pas développé sans demande de changement.
   Sources
   MVP et revue d'architecture, dossier
   hébergeur, modèle de données,
   comptes rendus des 3 ateliers
   Génération avec outil IA
   Un chapitre à la fois, à partir des
   décisions prises
   4-8 jan.
   Relecture écrite
   Développeur : faisabilité · DSI :
   architecture et sécurité · DGPA :
   règles métier
   8 -11 janv.
   Comité de validation
   Arbitrage des derniers points, gel en
   v1.0, go des sprints
   11 janv.
   COMMENT LE GÉNÉRER
   1
   Un chapitre à la fois
   à partir des sources et des
   décisions qui le concernent
   2
   Les décisions d'abord
   une question restée ouverte
   est signalée avec son
   responsable, jamais complétée
   3
   Relecture croisée
   faisabilité, architecture et
   sécurité, règles métier
   4
   Cohérence vérifiée
   chaque règle renvoie à ses
   données, chaque
   fonctionnalité à son chapitre
   5
   Gel en v1.0
   puis toute modification passe
   par une demande de
   changement datée
   27
   CONTENU DU DOSSIER TECHNIQUE
   Chapitre Contenu Validé par
6. Périmètre et exigences Fonctionnalités de la V1 et leur priorité, hors périmètre explicite, exigences non
   fonctionnelles DGPA
7. Parcours et cas d'utilisation Parcours par acteur, écrans, cas nominaux et cas d'erreur, maquettes DGPA
8. Architecture technique Composants, modules, déploiement chez l'hébergeur, décisions d'architecture argumentées DSI
9. Modèle de données Schéma relationnel, contraintes, index, historisation, archivage, migrations DSI, DGPA
10. Référentiels Contenu, source, propriétaire et procédure de mise à jour de chaque référentiel DGPA
11. Règles de gestion et traitements Contrôles, seuils, alertes, rapprochement, validations, calcul de la prime, traitements
    planifiés DGPA
12. API et intégrations Contrat OpenAPI, SMS, imports, échanges avec les industriels DSI
13. Identification et KYC du producteur Enrôlement, QR code signé, carte, révocation, consentement DGPA, DSI
14. Application collecteur et hors ligne Stockage local, synchronisation, conflits, sécurité du terminal DSI
15. Sécurité Matrice des habilitations, authentification, chiffrement, journal d'audit, conformité RSSI
16. Tests et acceptation Stratégie de test, critères d'acceptation, données de test, procès-verbaux DGPA, DSI
17. Exploitation Environnements, déploiement, supervision, sauvegarde, support DSI
18. Backlog Fonctionnalités découpées par sprint, avec estimation et critères d'acceptation DGPA, développeur
    28
    RECOMMANDATIONS : CONCEVOIR AVANT DE CODER
    Pendant le cadrage, le développeur fait… … et ne fait pas
    Participe aux trois ateliers et prépare ses questions et propositions Coder des écrans ou des règles métier « pour gagner du temps »
    Met en place le socle : dépôt au nom du client, intégration continue,
    environnement de développement, squelette vide Reprendre le code du MVP tel quel comme base de production
    Mène de courtes expérimentations (2 jours au plus) : scan QR et hors
    ligne sur un terminal réel, synchronisation, SMS Prolonger une expérimentation en développement de fonctionnalité
    Relit le modèle de données et le traduit en schéma de test Créer le schéma de production avant sa validation à l'atelier 2
    Estime chaque fonctionnalité et signale ce qui ne tient pas dans 5
    sprints Accepter un périmètre qu'il juge irréaliste sans le dire
    Pendant la relecture (22 déc. – 8 janv.) : range le dossier dans le dépôt
    et prépare les consignes IA Commencer à coder avant le comité de validation du …….
    29
    RECOMMANDATIONS : CODER AVEC OUTIL IA
    Aucune fonctionnalité n'est codée avant le gel du dossier technique le 11 janvier. Ensuite, tout le développement se fait avec outil de coding IA, en partant
    systématiquement du dossier technique validé.
    Les règles du développement
19. Le dossier technique fait foi : un écart est décidé et écrit avant d'être
    codé
20. Une fonctionnalité n'entre dans un sprint que si elle est prête : règle
    écrite, données, maquette, critères d'acceptation
21. Le contrat avant le code : API en OpenAPI, schéma en migrations
    versionnées
22. Les règles de gestion sont testées automatiquement, cas limites
    compris
23. Chaque décision technique non triviale est notée en une page
24. Démonstration à chaque fin de sprint, sur l'environnement de recette
25. Pas de données réelles hors production
    Coder avec Claude Code, à partir du dossier technique
    • Claude Code est l'outil de développement retenu : chaque demande
    part d'un chapitre, d'une règle de gestion ou d'une fonctionnalité du
    backlog
    • Préparer le terrain pendant la relecture : dossier technique rangé par
    chapitre dans le dépôt, fichier de consignes du projet (CLAUDE.md) lu à
    chaque session
    • Fonctionnalité par fonctionnalité : à partir de la règle et des critères
    d'acceptation, tests écrits d'abord
    • Relire tout le code généré avant fusion ; Claude Code ne tranche
    aucune question métier
    • Tenir le dossier à jour : toute décision est écrite avant d'être codée ;
    cohérence code-schéma-dossier vérifiée à chaque fin de sprint
    •A valider
    30
    5
    SPRINTS, GOUVERNANCE ET PROCHAINES ÉTAPES
    31
    CINQ SPRINTS DE DEUX SEMAINES
    Du 11 janvier au 26 mars, développés sous outil de coding IA; chaque sprint livre des fonctionnalités testées et acceptées. Contenu indicatif, ajusté au
    périmètre figé à l'atelier 3 et au backlog du dossier technique.
    Sprint Dates Contenu principal Ce qui est recetté
    Sprint 1 - Socle, référentiels,
    enrôlement 12 - 27 janv.
    Authentification et habilitations, référentiels, enrôlement et
    KYC du producteur, génération de la carte QR
    Enrôler un producteur et imprimer sa carte ; accès
    limité à son périmètre
    Sprint 2 - Collecte à la ferme 1 fév.- 12 févr.
    Application collecteur : scan QR, contrôle du lait, saisie
    hors ligne, synchronisation ; SMS au producteur
    Tournée complète avec coupure réseau ; test de
    terrain dans un centre pilote
    Sprint 3 - Centre et logistique 15 fév. - 27 févr.
    Séances du centre, qualité, expéditions avec bon de
    livraison, réceptions chez l'industriel
    Une journée de collecte de bout en bout, de la
    ferme à l'usine
    Sprint 4 - Contrôles et prime 1 mars - 12 mars
    Rapprochement, alertes, validations mensuelles CRDA et
    DGPA, calcul de la prime, registre des paiements Un mois fictif complet jusqu'au calcul de la prime
    Sprint 5 - Pilotage et mise en
    service 15 mars - 26 mars
    Tableaux de bord, exports, reprise des données, tests de
    charge et d'intrusion, déploiement en production,
    formation
    Recette finale et feu vert pour le pilote
    32
    COMMENT UN SPRINT EST ACCEPTÉ
    1
    Avant
    Le product owner et le développeur valident les fonctionnalités et leurs
    critères d'acceptation
    2
    Pendant
    Livraison continue sur l'environnement de recette ; les recetteurs testent au
    fil de l'eau
    3
    Dernier jour
    Démonstration (1 h), puis une demi-journée de recette sur des scénarios
    préparés
    4
    Règle de passage
    0 anomalie bloquante, 0 majeure ; les mineures sont planifiées
    5
    Procès-verbal
    Signé par le product owner, avec anomalies et demandes de changement
    Définition de « terminé » pour une fonctionnalité
    ✓ Critères d'acceptation vérifiés
    ✓ Tests automatisés écrits et au vert
    ✓ Code relu
    ✓ Déployé sur l'environnement de recette
    ✓ Documentation et dossier technique à jour
    ✓ Libellés français et arabe présents
    33
    GOUVERNANCE DU PROJET
    Le calendrier tient à trois conditions : un product owner DGPA disponible, des décisions prises en séance et non reportées, un environnement de recette livré
    par l'hébergeur avant le sprint 2.
    Comité de pilotage
    Participants
    Décideur DGPA, DSI, chef de
    projet
    Fréquence
    Aux jalons J1, J3 et J9
    Rôle
    Valide les jalons et arbitre les
    dérives
    Point projet
    Participants
    Product owner, chef de projet,
    développeur
    Fréquence
    Chaque semaine, 45 min
    Rôle
    Avancement, décisions, risques
    Revue de sprint
    Participants
    Product owner, recetteurs, DSI,
    développeur
    Fréquence
    Toutes les deux semaines
    Rôle
    Démonstration, recette, procèsverbal
    Registre des décisions
    Participants
    Tenu par le chef de projet
    Fréquence
    En continu
    Rôle
    Trace chaque décision et
    chaque changement au dossier
    technique
    34
    RISQUES ET PARADES
    Risque Effet Parade
    Décisions reportées d'atelier en atelier Dossier technique incomplet, sprints
    décalés
    Chaque question a un responsable et une date ; arbitrage par le
    comité à J2 au plus tard
    Développeur qui code avant le gel du
    dossier Allers-retours, refonte Règles de la section recommandations ; socle et expérimentations
    seulement
    Périmètre trop large pour un seul
    développeur Sprints 4 et 5 incomplets Priorisation à l'atelier 2, estimation par le développeur avant le gel
    Environnements de l'hébergeur en retard Recette impossible sur l'infrastructure
    cible Environnement temporaire de recette ; commande décidée dès J1
    Recetteurs peu disponibles Recette bâclée, anomalies découvertes
    en pilote Recetteurs nommés et créneaux réservés dès maintenant
    Opérateur SMS non contractualisé Pas de reçu au producteur au sprint 2 Consultation lancée dès l'atelier 3
    Relecteurs du dossier indisponibles à la
    rentrée
    Validation et démarrage des sprints
    décalés Créneaux de relecture bloqués du 8 au 11 janvier
    35
    PROCHAINES ÉTAPES
    1
    Confirmer les dates
    des ateliers et du comité de validation avec la DGPA et la
    DSI
    2
    Envoyer le dossier hébergeur
    Une semaine avant l'atelier 1 / Cloud WB pour le staging ?
    3
    Préparer le modèle de données
    support de présentation pour la séquence dédiée de
    l'atelier 2
    4
    Désigner les acteurs
    product owner DGPA, recetteurs par profil, relecteurs du
    dossier (créneaux du 08 au 11 janvier)
    5
    Lancer le travail avec le développeur
    première séance sur ses questions et propositions
    6
    Ouvrir les outils
    dépôt de code au nom du client et registre des décisions

---

Exigences métier — référentiel pour les tests
de bout en bout
Plateforme nationale de suivi de la collecte du lait cru · DGPA
Dec 7, 2026 · MBouattour

1. Objet et conventions
   Ce document liste les exigences métier de la plateforme, une par ligne, chacune avec son
   résultat attendu. Chaque cas de test de bout en bout cite les identifiants qu'il couvre ; les
   parcours de la section 14 en donnent la base.
   Périmètre : tous les rôles et tous les écrans fonctionnels. Hors périmètre : performance,
   sécurité technique (authentification du Ministère, hébergement), API des partenaires,
   détail de l'ergonomie.
   Sources
   Prototype « Suivi National du Lait Cru », version 2.1.
   Document : détail des 14 alertes, table de blocage, décisions D1 à D14.
   Document : détail du référentiel producteurs, de la carte QR, de la collecte terrain et
   des paiements, points L1 à L9.
   Retour de l'équipe de développement du 02/12/2026.
   Cahier des charges des centres de collecte (2005) ; décision conjointe n° 3109 du 21
   mai 2015.
   Identifiants
   Préfixe Domaine Section
   ACC Accès, rattachement, rôles 2
   REF Référentiel des centres et des unités 3
   DEC, EXP, IMP Déclarations, expéditions, import du centre 4
   REC Réceptions de l'unité 5
   PRD, COL, PAY Producteurs, collecte terrain, paiements 6
   PIL Tableau de bord, supervision, rapprochement 7
   Page 1 of 44
   Règles de lecture
   Chaque tableau d'exigences a trois colonnes : identifiant, règle, résultat attendu.
   Le texte entre guillemets est le message exact attendu en français.
   [À confirmer Dn] ou [À confirmer Ln] : la règle cible n'est pas encore décidée ; le test
   vise la proposition, à revoir après décision (D = spécification des alertes, L = module
   éleveur).
   [Écart prototype] : le prototype se comporte autrement ; le test vise la cible.
   Les dates sont à l'heure de Tunis ; « aujourd'hui » est la date du jour à Tunis ; J est le jour
   de la collecte.
   Les tests n'utilisent que des données fictives (section 15).
2. Accès, rôles et rattachement
   Un compte n'accède à un espace de travail qu'après rattachement par la DGPA à un rôle,
   un périmètre et une date d'effet. Huit profils existent : DGPA, CRDA, centre, collecteur,
   superviseur, unité, contrôleur, compte non rattaché.
   Menus attendus par rôle
   Préfixe Domaine Section
   ALT Alertes 8
   VAL Validation mensuelle et gel 9
   PRI, DOS Prime, dossier de subvention 10
   ANA Qualité, finances, observatoire, analyses, exports,
   pilote
   11
   PAR Paramètres, historique 12
   TRA Exigences transverses 13
   E2E Parcours de bout en bout 14
   Page 2 of 44
   Tous les rôles ont en plus : Modèle opérationnel, Cadre réglementaire. Compteurs sur les
   menus : Alertes (7 derniers jours), Rapprochement (anomalies de la veille), Dossiers
   (DGPA : complets à décider ; CRDA : déposés à instruire), Comptes (demandes en
   attente).
   Exigences
   Rôle Menus
   DGPA Tableau de bord, Gouvernorats, Rapprochement
   J/J+1, Alertes, Qualité & lots, Validation nationale,
   Prime & conformité, Dossiers de subvention,
   Paiements & finances, Exploitations & troupeaux,
   Bilan du pilote, Observatoire, Analyses, Export
   Excel ; Administration : Référentiel, Comptes,
   Paramètres
   CRDA Tableau de bord, Centres du gouvernorat,
   Rapprochement J/J+1, Alertes, Qualité & lots,
   Validation mensuelle, Dossiers de subvention,
   Prime & conformité, Paiements & finances,
   Exploitations & troupeaux, Bilan du pilote,
   Observatoire, Analyses, Export Excel
   Centre de collecte Ma déclaration, Producteurs, Paiements, Dossier
   de subvention
   Collecteur Ma tournée
   Superviseur de centre Supervision du centre, Exploitations & troupeaux
   Unité de transformation Réceptions
   Contrôleur Ministère Ceux de la DGPA, sans le groupe Administration
   Compte non rattaché Accès à la plateforme
   ID Règle Résultat attendu
   ACC01
   Compte sans identité connue ouvre la
   plateforme
   « Identité non disponible. » et «
   Connectez-vous à votre compte pour
   demander l'accès à la plateforme. »
   Page 3 of 44
   ID Règle Résultat attendu
   ACC02
   Compte connecté non rattaché Badge « Compte non rattaché » ; seuls
   les menus du dernier profil du tableau
   ACC03
   Demande d'accès : rôle parmi centre,
   collecteur, superviseur, unité, CRDA,
   contrôleur ; cible = centre non radié,
   unité, gouvernorat ayant des centres
   actifs, ou « National » ; fonction
   facultative (100 caractères)
   « Demande envoyée à la DGPA. » ;
   bandeau « Demande envoyée le
   JJ/MM/AAAA » et « En attente de
   validation par la DGPA. » ; le bouton
   devient « Modifier la demande »
   ACC04
   Demande ou rattachement sans cible « Choisissez le centre, l'unité ou le
   gouvernorat. »
   ACC05
   Demande en attente côté DGPA Ligne dans Comptes → Demandes de
   rattachement (compte, demande,
   fonction, reçue) ; compteur du menu
   Comptes + 1
   ACC06
   La DGPA refuse « Demande refusée. » ; le demandeur
   voit « Votre précédente demande a été
   refusée par la DGPA. Vous pouvez en
   formuler une nouvelle. »
   ACC07
   La DGPA rattache depuis la demande :
   rôle et cible pré-remplis, date d'effet
   par défaut au 1er du mois en cours
   « Rattachement enregistré. » ; le compte
   passe dans Comptes rattachés
   (rattachement, depuis le, par) ; la
   demande disparaît
   ACC08
   Compte rattaché se reconnecte Il voit les menus de son rôle et un badge
   avec son rattachement, par exemple «
   Centre de collecte · CL0105 — … »
   ACC09
   Modification d'un rattachement L'ancien reste valable jusqu'à la veille de
   la nouvelle date d'effet ; ses saisies
   passées restent prises en compte
   ACC10
   Retrait « Rattachement retiré : le compte n'a
   plus accès aux déclarations. » ; le
   compte revoit l'écran de demande ; ses
   saisies jusqu'au jour du retrait restent
   valides
   Page 4 of 44
3. Référentiel des centres et des unités
   La DGPA est seule à gérer le référentiel. Un centre est actif, suspendu ou radié ; chaque
   changement de statut est une décision datée, motivée et tracée.
   Transitions de statut
   ID Règle Résultat attendu
   ACC-11 Rattachement direct : recherche d'une
   personne de l'organisation à partir de 2
   caractères
   Résultats avec le rattachement actuel
   s'il existe ; rattachement possible sans
   demande
   ACC12
   Saisie d'un compte hors de son rôle, de
   son périmètre ou de sa date d'effet
   Refusée par le serveur, ou écartée des
   totaux avec l'alerte rejet [À confirmer
   D8]
   ACC13
   DGPA : sélecteur « Espace » Choix entre DGPA, Mon rattachement
   (si rattaché) et aperçus centre,
   superviseur, collecteur, CRDA, unité,
   contrôleur, avec choix de la cible
   ACC14
   Aperçu d'un profil par la DGPA Bandeau « Aperçu en lecture seule … » ;
   aucun enregistrement possible
   ACC15
   La DGPA rattache son propre compte
   (test)
   L'espace « Mon rattachement » apparaît
   ; ses droits DGPA restent entiers
   ACC16
   Contrôleur Ministère Bandeau « Profil contrôleur :
   consultation de l'ensemble des
   données nationales, sans aucune
   modification possible. » ; tous les
   boutons d'action inactifs ; une requête
   d'écriture est refusée
   ACC17
   Compte rattaché sans droit d'écriture
   sur la plateforme
   « Écriture refusée : votre niveau d'accès
   ne le permet pas. »
   ACC18
   Le CRDA ne voit et ne valide que son
   gouvernorat ; le centre, le collecteur et
   le superviseur que leur centre ; l'unité
   que ses réceptions
   Aucune donnée ni action hors
   périmètre, y compris par requête
   directe
   Page 5 of 44
   Exigences
   Statut actuel Actions possibles Statut obtenu
   Actif Suspendre, Radier Suspendu, Radié
   Suspendu Lever la suspension, Radier Actif, Radié
   Radié Réintégrer Actif
   ID Règle Résultat attendu
   REF01
   Consultation du référentiel Date de la liste officielle et nombre de
   centres ; compteurs actifs, suspendus,
   radiés ; recherche par code, nom,
   localité ou matricule fiscal ; filtres
   gouvernorat et statut. Sans résultat : «
   Aucun centre ne correspond aux filtres.
   »
   REF02
   Boutons d'action selon le statut Ceux du tableau ci-dessus, et
   seulement pour la DGPA
   REF03
   Suspension : date d'effet (aujourd'hui
   par défaut), fin prévue facultative,
   référence de décision facultative, motif
   obligatoire (cinq motifs proposés)
   « Centre CL0105 suspendu. » ; pastille «
   Suspendu jusqu'au JJ/MM/AAAA »
   REF04
   Suspension, radiation ou réintégration
   sans motif
   « Indiquez le motif de la décision. »
   REF05
   Fin prévue antérieure à la date d'effet « La fin prévue doit être postérieure à la
   date d'effet. »
   REF06
   Fin prévue dépassée Pas de levée automatique ; pastille «
   Suspendu — échéance dépassée »
   Page 6 of 44
   ID Règle Résultat attendu
   REF07
   Centre suspendu Bandeau sur l'écran du centre (date,
   motif) ; déclaration et expédition
   refusées : « Ce centre est suspendu : la
   déclaration est bloquée. » ; le centre
   sort des listes actives, des relances et
   du calcul de la prime ; son historique
   reste consultable
   REF08
   Levée : date de reprise, motif facultatif « Suspension du centre CL0105 levée. » ;
   le centre redevient actif
   REF09
   Radiation : date d'arrêt, motif
   obligatoire
   « Centre CL0105 radié. » ; pastille « Radié
   le JJ/MM/AAAA » ; ligne grisée ; centre
   exclu des listes actives, relances et
   prime ; déclarations passées
   consultables
   REF10
   Réintégration : date de reprise, motif
   obligatoire
   « Centre CL0105 réintégré. » ; statut
   actif
   REF-11 Journal des décisions Chaque décision : date d'effet (et fin),
   centre, décision, motif, référence,
   auteur, moment de la saisie ; 40
   dernières, la plus récente en premier
   REF12
   Ajout d'un centre sans code ou sans
   nom
   « Le code et le nom du centre sont
   obligatoires. »
   REF13
   Ajout avec un code existant Centre actif ou suspendu : « Ce code
   existe déjà au référentiel. » ; centre
   radié : « Ce code appartient à un centre
   radié : réintégrez-le plutôt que de le
   recréer. »
   REF14
   Ajout valide (gouvernorat, localisation,
   matricule fiscal, capacité facultative)
   « Centre <nom> enregistré. » ; actif tout
   de suite ; mention « ajouté par la DGPA »
   ; matricule fiscal en majuscules
   REF15
   Liste des unités de transformation Identifiant, nom, gouvernorat
   Page 7 of 44
4. Déclarations du centre
   Le centre déclare deux séances par jour (matin et soir), puis chaque citerne expédiée
   avec son bon de livraison. Il peut aussi importer ses séances depuis le gabarit national.
   Toute correction crée un ajustement tracé.
   Champs de la séance : date (au plus aujourd'hui), séance, quantité acceptée (L), quantité
   refusée (L, 0 par défaut), éleveurs livrants, collecteurs ou tournées, motif de refus,
   température, acidité, densité, eau ajoutée, matière grasse, matière protéique, test à
   l'alcool, formol, goût-couleur-odeur, justification.
   Séance
   ID Règle Résultat attendu
   REF16
   Capacité de refroidissement Sert au plafond de saisie (+ 20 %) et à
   l'alerte capacite. Non renseignée : «
   Capacité de refroidissement non
   renseignée : pas de contrôle de plafond.
   »
   ID Règle Résultat attendu
   DEC01
   Indicateurs de l'écran Séances du trimestre faites sur
   attendues et complétude en % ; collecté
   du trimestre ; accepté en unité ; prime
   estimée « Sous réserve de validation de
   la commission » ; pastilles « Matin
   déclaré » ou « Matin manquant », idem
   soir
   DEC02
   Déclaration valide « Séance du Matin du 01/12/2026
   enregistrée : 1 250 L. » ; heure
   enregistrée automatiquement ; canal «
   Web »
   DEC03
   Quantité acceptée nulle ou absente « Indiquez une quantité collectée
   supérieure à zéro. »
   DEC04
   Date future « La date ne peut pas être postérieure à
   aujourd'hui. »
   Page 8 of 44
   ID Règle Résultat attendu
   DEC05
   Séance supérieure à 1,2 × la capacité « Quantité supérieure de plus de 20 % à
   la capacité du centre (3 000 L). Corrigez
   la saisie ou faites réviser la capacité. »
   DEC06
   Refus supérieur à 0 sans motif « Tout refus doit être motivé : précisez le
   motif de refus. »
   DEC07
   Qualité obligatoire (paramètre actif
   par défaut) sans température, acidité
   ou densité
   « Qualité obligatoire (V2) : renseignez la
   température, l'acidité et la densité de la
   séance. ». Paramètre désactivé : la
   qualité devient facultative
   DEC08
   Variation inhabituelle sans justification
   : au moins 5 séances comparables
   (même séance, 21 jours, 14 au plus),
   écart d'au moins 200 L et plus de 1,5
   fois ou moins de 1/1,5 fois la moyenne
   Avertissement « Quantité inhabituelle : 1
   600 L contre 1 000 L en moyenne sur les
   dernières séances. Renseignez la
   justification pour confirmer. » ; rien n'est
   enregistré. Avec justification :
   enregistré
   DEC09
   Séance déjà déclarée, sans motif de
   correction
   Bouton « Corriger la déclaration » ; «
   Cette séance est déjà déclarée :
   indiquez le motif de la correction
   (ajustement tracé). »
   DEC10
   Correction avec motif « Ajustement enregistré pour la séance
   du Matin du 01/12/2026 : 1 200 L. La
   valeur initiale reste dans la piste d'audit.
   » ; pastille « Ajusté ×1 » ; ligne dans le
   journal des ajustements (PIL-09) ; 10
   valeurs précédentes conservées
   DEC-11 Mois validé par le CRDA ou au national Bandeau « novembre 2026 est validé par
   le CRDA : les déclarations de ce mois
   sont figées. » (ou « … au niveau national
   … ») ; bouton inactif
   DEC12
   Collecte terrain existante pour la date
   et la séance
   Encadré avec le total des collecteurs
   (COL-05)
   DEC13
   Régularité des 7 derniers jours Un statut par jour : « Complet », « Matin
   seul », « Soir seul », « Non déclaré »
   Page 9 of 44
   Expédition
   Import du gabarit (canal 2)
   ID Règle Résultat attendu
   DEC14
   Dernières déclarations 14 lignes : date, séance, collecté, refusé,
   acidité, eau ajoutée, canal (Web ou
   Import), pastille d'ajustement, délai
   depuis la déclaration
   ID Règle Résultat attendu
   EXP01
   Expédition valide : unité, n° de bon (40
   caractères), volume, heure, camion,
   chauffeur ; date = date choisie à l'écran
   « Expédition BL-0457 enregistrée : 5 000
   L vers <unité>. »
   EXP02
   Champs manquants Sans unité : « Choisissez l'unité
   destinataire. » ; sans bon : « Indiquez le
   numéro du bon de livraison. » ; volume
   nul : « Le volume chargé doit être
   supérieur à zéro. »
   EXP03
   Bon déjà déclaré par ce centre « Ce bon de livraison est déjà déclaré
   pour ce centre. »
   EXP04
   Stock affiché « Stock disponible estimé le
   JJ/MM/AAAA : X L (accepté du jour +
   reliquat de la veille) · déjà expédié : Y L. »
   EXP05
   Expédié du jour > stock × 1,01 + 1 L, sans
   justification
   Avertissement « Volume expédié (2 900
   L) supérieur au stock disponible estimé
   (2 700 L). Renseignez la justification
   pour confirmer. » ; avec justification :
   enregistré et alerte stock
   EXP06
   Centre suspendu, date future ou mois
   gelé
   Refus avec le message correspondant
   (REF-07, DEC-04, DEC-11)
   EXP07
   Expéditions récentes (12) État par bon : « En attente de l'unité », «
   Concordant » (écart jusqu'à 1 %), « Écart
   à vérifier » (jusqu'à 5 %), « Écart
   significatif »
   Page 10 of 44
5. Réceptions de l'unité de transformation
   L'unité confirme chaque citerne reçue, bon par bon : la quantité qu'elle accepte devient la
   base de la prime du centre. Elle peut aussi importer ses réceptions depuis le gabarit
   national.
   Champs : date de réception, n° de bon, centre d'origine (déduit du bon), heure d'arrivée,
   quantité réceptionnée, quantité acceptée, température, acidité, densité, mouillage,
   matière grasse, matière protéique, laboratoire, antibiotiques (non testé, négatif, positif),
   motif de rejet codé (acidité, antibiotiques, mouillage, température, densité,
   organoleptique, autre), statut du lot (sans litige ou litige ouvert), motif de refus partiel.
   ID Règle Résultat attendu
   IMP-01 Gabarit téléchargeable Colonnes Date, Séance, Accepté (L), Refusé (L),
   Motif de refus, Éleveurs, Collecteurs,
   Température, Acidité, Densité, Mouillage ;
   formats acceptés .xlsx, .xls, .csv
   IMP02
   Colonnes obligatoires
   absentes
   « Colonnes non reconnues : le fichier doit
   contenir au moins Date, Séance et Accepté (L).
   Utilisez le gabarit. »
   IMP03
   Lignes invalides Rejet avec motif dans le journal (« Ligne 14 : refus
   sans motif ») : date invalide ou future, séance
   inconnue, quantité acceptée manquante, refus
   sans motif, mois déjà validé, capacité dépassée
   de plus de 20 %, qualité obligatoire manquante,
   doublon dans le fichier
   IMP04
   Séance déjà déclarée Ignorée ; elle se corrige par le formulaire, avec
   motif
   IMP05
   Import confirmé Résumé « 28 séance(s) prête(s) à importer · 2
   déjà déclarée(s), ignorée(s) · 1 ligne(s)
   rejetée(s). », puis « 28 séance(s) importée(s) et
   horodatée(s). » ; canal « Import »
   IMP06
   Valeurs de séance acceptées « matin », « soir », leurs initiales, 1 ou 2, et les mots
   arabes équivalents
   Page 11 of 44
   ID Règle Résultat attendu
   REC01
   Indicateurs de l'écran Réceptionné du jour et nombre de bons
   ; accepté et % du réceptionné ; refusé ;
   bons en attente et litres
   REC02
   Bons en attente Bons destinés à cette unité, expédiés
   depuis 2 jours au plus et sans réception
   ; listés (bon, centre, date et heure,
   camion, chargé) et proposés dans la
   saisie
   REC03
   Réception valide « Réception du 01/12/2026 validée : 4
   800 L acceptés sur 5 000 L. »
   REC04
   Bon déclaré par un autre centre que
   celui choisi
   « Ce bon de livraison a été déclaré par
   un autre centre (CL0108). »
   REC05
   Ni centre ni bon reconnu Sans bon : « Choisissez le centre
   d'origine. » ; bon inconnu : « Choisissez
   le centre d'origine, ou un bon de
   livraison déclaré par un centre. »
   REC06
   Quantité réceptionnée nulle « Indiquez la quantité réceptionnée. »
   REC07
   Accepté supérieur au reçu « La quantité acceptée ne peut pas
   dépasser la quantité réceptionnée. »
   REC08
   Reçu supérieur au chargé × 1,01 sur ce
   bon
   « Quantité reçue (5 100 L) supérieure
   au volume chargé par le centre (5 000
   L) sur ce bon, au-delà de la tolérance de
   mesure. »
   REC09
   Accepté inférieur au reçu sans motif
   codé ni texte
   « Une quantité refusée doit être
   motivée (nomenclature ou texte). »
   REC10
   Date future « La date ne peut pas être postérieure à
   aujourd'hui. »
   REC-11 Réception d'un mois déjà validé Refusée [À confirmer PO] [Écart
   prototype] : le prototype l'accepte
   Page 12 of 44
6. Producteurs, collecte terrain et paiements
   Le centre tient le référentiel de ses producteurs, le collecteur enregistre chaque livraison
   chez le producteur, et le centre déclare chaque mois ses paiements. Les règles détaillées,
   champs et messages sont dans Document ; ce tableau en donne les points à tester.
   Producteurs
   ID Règle Résultat attendu
   REC12
   Rapprochement (25 dernières
   réceptions)
   Chargé sur le bon (ou déclaré par le
   centre ce jour-là), réceptionné,
   accepté, écart ; état « Pas de
   déclaration », « Concordant » (jusqu'à 2
   %), « Écart à vérifier » (jusqu'à 5 %), «
   Écart significatif » ; pastilles «
   Antibiotiques » et « Litige ouvert »
   REC13
   Accepté en unité Repris comme base de la prime dans
   l'écran du centre, la prime et le dossier
   REC14
   Import : colonnes Date, Centre, Bon,
   Reçu, Accepté, Motif, Température,
   Acidité, Densité, Mouillage,
   Antibiotiques ; Date, Centre, Reçu et
   Accepté obligatoires
   Sinon : « Colonnes Date, Centre, Reçu
   et Accepté introuvables : utilisez le
   gabarit. »
   REC15
   Import : lignes invalides Rejet avec motif : date invalide ou
   future, centre inconnu, quantités
   incohérentes, refus sans motif, reçu
   supérieur au chargé. Résumé « 12
   réception(s) prête(s) · 1 ligne(s)
   rejetée(s). » puis « 12 réception(s)
   importée(s). »
   REC16
   Réception saisie par un compte non
   rattaché à l'unité à cette date
   Refusée ou écartée (ACC-12)
   ID Règle Résultat attendu
   PRD01
   Création avec nom et CIN valides « Producteur P-CL0105-0001 enregistré. » ;
   identifiant = numéro suivant du centre
   Page 13 of 44
   ID Règle Résultat attendu
   PRD02
   Contrôles de la fiche Messages de la section 4 du module
   éleveur : CIN à 8 chiffres, téléphone à 8,
   RIB à 20, RIB exigé pour un virement,
   coordonnées ensemble et en Tunisie, CIN
   déjà présente dans le centre,
   recensement non futur
   PRD03
   Modification Même identifiant, même clé de carte ;
   nouveau point d'historique du troupeau si
   l'effectif ou la date change
   PRD04
   Producteur inactif Absent de la tournée, des paiements et
   des cartes ; scan refusé
   PRD05
   Données sensibles CIN, téléphone, RIB masqués ; « Afficher »
   (compte auteur seulement) les montre en
   clair et crée une ligne au journal des
   consultations ; ouvrir une fiche protégée
   pour la modifier est aussi tracé
   PRD06
   Fiches encore en clair Bandeau et bouton « Protéger ces
   données » → « 3 fiche(s) protégée(s) : CIN,
   téléphone et RIB ne sont plus lisibles par
   les autres comptes. »
   PRD07
   Cartes QR Planche des cartes sélectionnées ou de
   tous les actifs → « Planche de cartes
   téléchargée : ouvrez le fichier puis
   imprimez-le. » ; le QR ne contient ni CIN ni
   RIB
   PRD08
   Réémission « Carte de P-CL0105-0007 réémise :
   l'ancienne carte sera refusée au scan. »
   PRD09
   Import du référentiel « 85 producteur(s) prêt(s) dont 12 mise(s)
   à jour · 3 ligne(s) rejetée(s). » puis « 85
   producteur(s) enregistré(s). » ; un
   producteur connu (même CIN) est mis à
   jour
   Page 14 of 44
   Collecte terrain
   ID Règle Résultat attendu
   PRD10
   Relever la position « Position relevée : vérifiez puis
   enregistrez. » ou « Position indisponible
   sur cet appareil : saisissez la latitude et la
   longitude. »
   PRD-11 Doublon de CIN entre centres, CIN
   protégées
   Toujours détecté [À confirmer L1] [Écart
   prototype] : le prototype ne voit pas les
   CIN protégées
   ID Règle Résultat attendu
   COL01
   Scan d'une carte valide puis saisie
   des litres
   Fiche avec « Carte vérifiée » ; « Livraison de
   P-CL0105-0007 enregistrée : 42,0 L à 07:15.
   »
   COL02
   Scan refusé Carte d'un autre centre, inconnue, réémise,
   producteur inactif, identifiant introuvable :
   messages de la section 6 du module
   éleveur
   COL03
   Saisie par liste « 12 livraison(s) enregistrée(s) et
   horodatée(s). » ; rien de nouveau : « Aucun
   volume nouveau ou modifié à enregistrer. »
   COL04
   Hors ligne « Réseau indisponible : 12 livraison(s)
   conservée(s) sur l'appareil,
   synchronisation automatique au retour de
   la connexion. » ; au retour du réseau : « 12
   saisie(s) synchronisée(s). »
   COL05
   Encadré sur l'écran du centre Total des litres, nombre de producteurs et
   de collecteurs ; couverture partielle
   signalée
   COL06
   Centre non actif, date future, mois
   gelé
   Saisie refusée
   COL07
   Aucun producteur au référentiel « Aucun producteur au référentiel du
   centre »
   Page 15 of 44
   Paiements
7. Pilotage quotidien
   Le tableau de bord montre la journée en cours ; le superviseur vise chaque journée de son
   centre ; le rapprochement J/J+1 compare, centre par centre, ce qui a été reçu, accepté,
   expédié et validé la veille.
   Tableau de bord et gouvernorats
   ID Règle Résultat attendu
   PAY-01 Choix du mois Mois en cours et deux précédents ; mois
   précédent par défaut ; quantité payée
   proposée = livré du mois
   PAY02
   Enregistrement « 42 paiement(s) enregistré(s) pour
   novembre 2026. » ; net = quantité × prix −
   retenues, au millime
   PAY03
   Lignes invalides Refus avec le nom du producteur : prix
   manquant, « RIB manquant pour un
   virement », « retenues supérieures au brut »
   PAY04
   Aucune quantité saisie « Aucun paiement saisi. »
   PAY05
   Paiement d'un collecteur ou
   transporteur
   Sans bénéficiaire ou montant : « Indiquez le
   bénéficiaire et le montant. » ; sinon «
   Paiement enregistré. »
   PAY06
   Indicateurs du centre Net payé ; producteurs payés et prix moyen
   ; quantité payée face à l'accepté du mois,
   écart en % ; part bancarisée et montant en
   espèces
   PAY07
   Rapprochement CRDA et DGPA Écart entre quantité payée et collecte
   acceptée : jusqu'à 2 % « Concordant »,
   jusqu'à 5 % « Écart à vérifier », au-delà «
   Écart significatif »
   Page 16 of 44
   Supervision du centre
   ID Règle Résultat attendu
   PIL-01 Périmètre DGPA : national ; CRDA : son gouvernorat
   PIL02
   Indicateurs Collecté aujourd'hui (détail matin et soir) ; usiné
   aujourd'hui (accepté par les unités) ; écart
   collecte / usine en L et en % du collecté ; centres
   ayant déclaré sur les centres actifs, dont avec les
   deux séances ; alertes des 7 derniers jours ;
   anomalies de la veille et centres silencieux
   PIL03
   Graphique Collecte du matin, du soir et usiné par jour, sur 7
   à 14 jours
   PIL04
   Répartition du jour (DGPA) Par gouvernorat : centres déclarants sur le total,
   séances reçues sur le double, collecté, usiné ;
   ligne « Total national »
   PIL05
   Centres du gouvernorat
   (CRDA)
   Par centre : statut du jour, matin, soir, usiné
   PIL06
   À relancer Centres sans déclaration complète aujourd'hui.
   DGPA : par gouvernorat avec « Voir les centres ».
   Tous complets : « Tous les centres actifs ont
   déclaré leurs deux séances. »
   PIL-07 Statut du jour d'un centre « Complet », « Matin seul », « Soir seul », « Non
   déclaré »
   PIL08
   Écran Gouvernorats DGPA choisit le gouvernorat ; CRDA voit le sien ;
   graphique et tableau des centres du jour
   ID Règle Résultat attendu
   PIL09
   Journal des 8 derniers jours Par jour : matin, soir, refusé, total des
   collecteurs, expédié, reçu par l'unité,
   état du rapprochement (« Cohérent », « À
   vérifier », « Séance manquante », «
   Réception attendue », « Écart », «
   Réception sans déclaration », « Aucune
   donnée »), visa
   Page 17 of 44
   Rapprochement J/J+1
   ID Règle Résultat attendu
   PIL10
   Viser une journée qui a au moins une
   séance, avec observation facultative
   (160 caractères)
   « Journée du 30/11/2026 visée. » ; pastille
   « Visé » et observation ; aucune
   déclaration modifiée
   PIL-11 Journée sans séance Bouton « Viser » inactif
   PIL12
   Alertes du centre Liste des alertes des 7 derniers jours
   État d'un centre Condition
   Silencieux Ni déclaration, ni expédition, ni réception ce jour-là
   Attente usine Déclaration ou expédition, sans réception
   Usine sans déclaration centre Réception sans déclaration ni expédition
   Concordant Écart jusqu'à 1 % entre la base (expédié s'il existe,
   sinon accepté) et le reçu à l'usine
   À vérifier Écart jusqu'à 5 %
   Écart > seuil Écart au-delà de 5 %
   Une seule séance Concordant, mais une des deux séances manque
   ID Règle Résultat attendu
   PIL13
   Date La veille par défaut ; au plus aujourd'hui
   PIL14
   Indicateurs Accepté au centre (et reçu au centre), expédié,
   reçu à l'usine (et validé), rejeté (centre et
   usine), anomalies avec écart total, centres
   silencieux sur les centres actifs
   PIL15
   Entonnoir Reçu au centre → accepté → expédié → reçu à
   l'usine → validé par l'usine, en litres
   Page 18 of 44
8. Alertes
   Les alertes sont calculées automatiquement à partir des déclarations ; elles ne modifient
   aucune donnée. Chaque type se teste juste en dessous et juste au-dessus de son seuil. Le
   détail et les exemples sont dans Document .
   Affichage et traitement
   ID Règle Résultat attendu
   PIL16
   Tableau des centres État selon le tableau ci-dessus ; tri par gravité
   puis par écart ; filtre « Tous les centres », «
   Anomalies seulement », « Centres silencieux » ;
   400 lignes au plus avec mention
   PIL-17 Journal des ajustements (30
   jours)
   Date, centre, séance, valeur initiale, valeur
   retenue, nombre d'ajustements, motif, moment
   de la déclaration
   ID Règle Résultat attendu
   ALT01
   Page Alertes 30 derniers jours ; boutons par type
   avec leur nombre ; filtre gouvernorat
   (DGPA) ; tri par date puis gravité ; 300
   lignes au plus ; seuils en vigueur
   rappelés en bas. Vide : « Aucune alerte
   sur la période. »
   ALT02
   Visibilité DGPA : toutes ; CRDA : son gouvernorat
   ; superviseur : son centre sur 7 jours ;
   contrôleur : toutes en lecture ; centre,
   unité, collecteur : aucune page Alertes
   ALT03
   Gravité Pastille rouge pour haute, orange pour
   moyenne
   ALT04
   Traitement d'une alerte, motif d'au
   moins 15 caractères, par un CRDA du
   gouvernorat du centre ou par la DGPA
   « Anomalie traitée et tracée. » ; l'alerte
   reste visible avec « Traitée », l'auteur, la
   date et le motif
   ALT05
   Motif vide « Le motif de résolution est obligatoire. »
   Page 19 of 44
   Déclenchement par type (seuils par défaut)
   ID Règle Résultat attendu
   ALT06
   Motif de 14 caractères Refusé ; 15 caractères : accepté
   ALT07
   Traitement par un CRDA d'un autre
   gouvernorat, par le contrôleur ou en
   aperçu
   Refusé
   ALT08
   Clé d'alerte Une alerte traitée le reste les jours
   suivants ; elle ne réapparaît pas comme
   ouverte
   ALT09
   Seuil modifié dans Paramètres Les mois ouverts sont recalculés ; un
   mois validé ne change pas
   ID Type Se déclenche Ne se déclenche
   pas
   Message
   ALT10
   silence
   (haute)
   Centre actif avec
   compte rattaché,
   dernière séance il y
   a 2 jours ou plus, ou
   aucune depuis le
   rattachement [À
   confirmer D2]
   Dernière séance
   hier ; centre sans
   compte rattaché ;
   centre suspendu
   ou radié
   « Aucune séance
   déclarée depuis 3
   jours (dernière :
   28/11/2026). »
   ALT11
   hausse
   (moyenne)
   Séance > 1,5 ×
   moyenne ET écart ≥
   200 L, avec au
   moins 5 séances
   comparables
   Une seule des
   deux conditions ;
   moins de 5
   séances
   comparables
   « Séance du matin : 1
   600 L, soit +60 % par
   rapport à la moyenne
   récente du centre (1
   000 L). »
   ALT12
   identiques
   (moyenne)
   Même quantité non
   nulle 3 jours de
   suite, même séance
   2 jours seulement ;
   jours non
   consécutifs
   « Séance du soir :
   même quantité (850
   L) déclarée 3 jours de
   suite. »
   Page 20 of 44
   ID Type Se déclenche Ne se déclenche
   pas
   Message
   ALT13
   lpe
   (moyenne)
   Litres par éleveur <
   2 ou > 80
   Exactement 2 ou
   80 ; éleveurs non
   renseignés
   « Séance du matin :
   96,0 L par éleveur
   déclaré (25 éleveurs),
   hors de la plage
   plausible. »
   ALT14
   capacite
   (haute)
   Total du jour >
   capacité
   Total égal à la
   capacité ; capacité
   non renseignée
   « 3 300 L collectés
   dans la journée pour
   une capacité de
   refroidissement de 3
   000 L. »
   ALT15
   collecteur
   (moyenne)
   Écart > 5 % entre
   collecteurs et reçu
   du centre,
   couverture
   complète
   Couverture
   partielle ; écart de
   5 % exactement
   « Séance du matin : 1
   260 L annoncés par
   les collecteurs, 1 180 L
   reçus au centre (6,3
   %). »
   ALT16
   stock (haute) Expédié du jour >
   stock estimé × 1,01

- 1 L
  Expédié dans la
  tolérance
  « 2 900 L expédiés
  pour un stock
  disponible estimé à 2
  700 L : perte ou
  volume non justifié. »
  ALT17
  livraison Écart chargé / reçu
  > 1 % : moyenne ; >
  > 5 % : haute [À
  >
  > > confirmer D4]
  > > Écart de 1 % ou
  > > moins
  > > « Bon BL-0457 : 5 000
  > > L chargés, 4 920 L
  > > reçus par l'unité (1,6
  > > %). »
  > > ALT18
  > > nonrecu
  > > (moyenne)
  > > Bon sans réception
  > > de l'unité, expédié
  > > avant-hier ou avant
  > > Bon expédié hier
  > > ou aujourd'hui
  > > « Bon BL-0460 (4 500
  > > L) sans réception
  > > déclarée par l'unité. »
  > > Page 21 of 44
  > > ID Type Se déclenche Ne se déclenche
  > > pas
  > > Message
  > > ALT19
  > > qualite Température > 8 °C,
  > > acidité hors 14–18
  > > °D, densité hors
  > > 1,028–1,034
  > > (moyenne) ;
  > > mouillage > 0,
  > > alcool, formol,
  > > antibiotiques
  > > positifs, divergence
  > > de mouillage
  > > (haute) ; un
  > > contrôle = une
  > > alerte
  > > Valeurs aux bornes
  > > (8 °C, 14 °D, 18 °D,
  > > 1,028, 1,034, 0 %)
  > > Messages du tableau
  > > 5.4 de la spécification
  > > des alertes
  > > ALT20
  > > nonmotive
  > > (moyenne)
  > > Refus sans motif, au
  > > centre ou à l'usine,
  > > arrivé par un autre
  > > canal que les
  > > formulaires
  > > — « 200 L refusés sans
  > > motif (usine). »
  > > ALT21
  > > kyc
  > > (moyenne)
  > > Même CIN active
  > > dans 2 centres ;
  > > plus de 40 L par
  > > vache et par jour
  > > 40 L par vache
  > > exactement
  > > « CIN ••••4567
  > > enregistrée dans 2
  > > centres : doublon
  > > potentiel. » ; « Ben
  > > Salah Ali : 45,0 L par
  > > vache et par jour,
  > > incohérent avec le
  > > cheptel déclaré. »
  > > ALT22
  > > rejet (haute) Saisie d'un compte
  > > non rattaché à la
  > > date [À confirmer
  > > > > D8]
  > > — « 12 séances (9 600 L)
  > > déclarées du
  > > 20/11/2026 au
  > > 26/11/2026 par un
  > > compte non rattaché
  > > à ce centre : écartées
  > > des totaux. »
  > > Page 22 of 44

9. Validation mensuelle et gel
   Chaque mois est validé d'abord par le CRDA pour son gouvernorat, puis par la DGPA au
   niveau national. Une validation fige les déclarations du mois et n'est acceptée par le
   serveur que si aucune alerte bloquante n'est ouverte.
   États d'un mois pour un gouvernorat
   Exigences
   ID Type Se déclenche Ne se déclenche
   pas
   Message
   ALT23
   Écart centre /
   usine
   journalier
   Ne se déclenche
   plus : remplacé par
   livraison et l'écart
   mensuel non
   expliqué
   — —
   État Passage possible Action
   Non validé Validé CRDA CRDA : valider
   Validé CRDA Non validé CRDA : annuler, tant que le national
   n'est pas validé
   Validé CRDA ou non
   validé
   Validé national DGPA : valider le national
   Validé national Validé CRDA ou non validé
   (état d'avant)
   DGPA : rouvrir le mois
   ID Règle Résultat attendu
   VAL01
   Mois proposés Les deux derniers mois clos ; le mois
   précédent par défaut
   Page 23 of 44
   ID Règle Résultat attendu
   VAL02
   Écran CRDA Par centre actif : séances déclarées sur
   attendues (2 par jour), collecté, usiné,
   écart en %, nombre d'alertes du mois ;
   total du gouvernorat ; statut « Non
   validé », « Validé par le CRDA le
   JJ/MM/AAAA » avec l'auteur, ou « Validé
   au niveau national le JJ/MM/AAAA »
   VAL03
   Validation CRDA sans alerte bloquante
   ouverte
   « Quantités de Sfax validées pour
   novembre 2026. » ; instantané
   enregistré (par centre : collecté, usiné,
   séances ; totaux ; résultat des contrôles
   et motifs) ; mois gelé pour le
   gouvernorat
   VAL04
   Validation CRDA avec une alerte
   bloquante ouverte
   Refus du serveur, bouton grisé,
   message avec le nombre d'alertes et
   leur liste ; même refus par requête
   directe. Types bloquants : table cible [À
   confirmer D1]
   VAL05
   Avertissements ouverts seulement Validation possible ; motif exigé [À
   confirmer D6]
   VAL06
   Annulation par le CRDA « Validation annulée. » ; le mois
   redevient modifiable pour les centres
   VAL07
   Annulation après validation nationale Bouton inactif ; « Le mois est validé au
   niveau national : la validation régionale
   ne peut plus être modifiée. »
   VAL08
   Écran national Par gouvernorat : nombre de centres, «
   Validé le JJ/MM/AAAA » ou « En attente
   — provisoire », collecté, usiné, écart ; «
   18 / 24 gouvernorats validés » ; total
   national
   VAL09
   Gouvernorats non validés au moment
   du national
   Message « 6 gouvernorats n'ont pas
   encore validé : leurs chiffres seront
   repris tels que déclarés, avec la
   mention « validé par la DGPA ». » ;
   source de ces gouvernorats = DGPA
   Page 24 of 44
10. Prime et dossier de subvention
    La prime vaut 115 millimes par litre accepté par une unité ; un centre y a pleinement droit si
    sa complétude déclarative atteint 98 %. Le centre la demande par un dossier trimestriel,
    instruit par le CRDA et décidé par la DGPA.
    Prime et conformité
    ID Règle Résultat attendu
    VAL10
    Validation nationale sans alerte
    bloquante ouverte
    « Mois de novembre 2026 validé au
    niveau national. » ; le mois devient la
    référence des exports, analyses et
    primes
    VAL-11 Validation nationale avec une alerte
    bloquante ouverte, y compris apparue
    après la validation régionale
    Refus ; la DGPA peut traiter l'alerte puis
    valider
    VAL12
    Réouverture du national « novembre 2026 rouvert : les CRDA
    peuvent corriger leur validation. » ; le
    gel CRDA reste en place tant que le
    CRDA n'annule pas ; les traitements
    d'alertes sont conservés
    VAL13
    Mois gelé Refus de toute séance, correction,
    expédition, livraison collecteur ou
    import du mois (DEC-11, EXP-06, COL06, IMP-03) ; réceptions : REC-11
    VAL14
    Source des chiffres mensuels Priorité : validé national, puis validé
    CRDA, puis historique importé, puis
    saisies provisoires ; pastilles « Validé
    national », « Validé CRDA », « Historique
    importé », « Provisoire », « Sources
    mixtes »
    VAL15
    Validation par un compte qui n'est pas
    CRDA de ce gouvernorat à la date de
    validation
    Refusée, ou sans effet (ACC-12)
    VAL16
    Contrôleur et aperçu DGPA Écrans visibles ; boutons de validation,
    d'annulation et de réouverture inactifs
    Page 25 of 44
    Dossier : états
    ID Règle Résultat attendu
    PRI-01 Choix du trimestre Trimestre en cours et trois précédents ; filtre
    gouvernorat pour la DGPA ; centres actifs du
    périmètre
    PRI02
    Calcul par centre Séances faites sur attendues (2 par jour
    écoulé du trimestre) ; complétude en % ;
    collecté ; accepté ; prime = accepté × 0,115 DT
    PRI03
    Éligibilité Complétude ≥ 98 % : « Éligible » ; ≥ 90 % : «
    Sous réserve » ; < 90 % : « Non éligible ».
    Bornes à tester : 98,0 %, 97,9 %, 90,0 %, 89,9
    %
    PRI04
    Aucune réception validée par une
    unité
    Accepté et prime affichés « — », avec la note
    explicative
    PRI05
    Indicateurs Litres éligibles, prime à engager (DT),
    centres conformes (≥ 98 %) sur le total,
    période du trimestre
    PRI06
    Centres suspendus ou radiés Exclus du calcul ; note « Les centres
    suspendus (n) et radiés (n) sont exclus du
    calcul. »
    État Libellé Suite possible
    Non constitué « Non constitué » Ajout d'une pièce
    En
    préparation
    « En préparation » Dépôt
    Déposé « Déposé — à instruire » Complet, incomplet, ou décision DGPA
    directe
    Incomplet « Incomplet — à compléter » Modification puis nouveau dépôt
    Complet « Complet — transmis à la
    DGPA »
    Approbation ou rejet
    Approuvé « Approuvé — 12 345 DT » Versements
    Page 26 of 44
    Dossier : préparation et dépôt (centre)
    État Libellé Suite possible
    Rejeté « Rejeté » —
    Payé « Payé » —
    ID Règle Résultat attendu
    DOS01
    Trimestres proposés Centre : trimestre en cours et quatre
    précédents, le précédent par défaut.
    CRDA et DGPA : les quatre trimestres
    précédents
    DOS02
    Frise Préparation, Dépôt, Instruction CRDA,
    Décision DGPA, Paiement ; étapes faites
    cochées, étape en échec en rouge
    DOS03
    Échéance Dernier jour du 3e mois après la fin du
    trimestre ; T3 2026 → « Échéance de
    dépôt : 31/12/2026 »
    DOS04
    Trimestre en cours « Trimestre en cours : vous pouvez
    préparer les pièces dès maintenant ; le
    dépôt sera possible après la clôture du
    trimestre. »
    DOS05
    Ajout d'une pièce : type (facture,
    relevé, attestation), mois, unité
    (facture), référence, date, montant,
    quantité (facture), fichier
    « Pièce « facture-oct.pdf » jointe (245
    Ko). »
    DOS06
    Champs manquants « Choisissez le fichier de la pièce. » ; «
    Indiquez le montant de la pièce. » ; «
    Indiquez la quantité facturée en litres. »
    Page 27 of 44
    ID Règle Résultat attendu
    DOS07
    Fichier non conforme Autre format : « Format non accepté :
    PDF, JPEG, PNG ou WebP uniquement. »
    ; PDF de plus de 1 Mo : « Fichier trop
    volumineux (1 350 Ko) : 1 Mo maximum.
    Numérisez en résolution plus faible ou
    en niveaux de gris. » ; une photo trop
    lourde est compressée
    automatiquement
    DOS08
    Ouverture d'une pièce « Empreinte vérifiée — fichier intact » ;
    fichier modifié : « Empreinte différente
    — fichier altéré »
    DOS09
    Suppression d'une pièce (dossier
    modifiable)
    « Pièce supprimée. »
    DOS10
    Contrôles croisés par mois « Facture manquante » ; « Preuve de
    paiement manquante » ; facturé >
    accepté × 1,02 : « Quantité facturée X L
    supérieure à la quantité acceptée Y L » ;
    « Aucune quantité acceptée déclarée
    par les unités ce mois » ; encaissé <
    facturé × 0,98 : « Montant encaissé X DT
    inférieur au montant facturé Y DT » ;
    sinon « Conforme »
    DOS-11 Conditions du dépôt Trimestre clos ET au moins une facture
    et une preuve pour chacun des trois
    mois. Sinon bouton inactif et « Le dépôt
    sera ouvert à la clôture du trimestre. » ou
    « Joignez une facture et une preuve de
    paiement pour chacun des trois mois. »
    DOS12
    Dépôt valide « Dossier déposé — accusé de réception
    n° DGPA-PL/2026-T3/CL0105/1. » ; état
    Déposé ; pièces figées : « Ce dossier est
    déposé : il n'est plus modifiable. »
    DOS13
    Dépôt après l'échéance Avertissement « Attention : le délai de
    dépôt de trois mois est dépassé ; le
    dossier sera signalé hors délai. » ; dépôt
    possible ; pastille « Hors délai »
    Page 28 of 44
    Dossier : instruction, décision, versements
    ID Règle Résultat attendu
    DOS14
    Accusé de réception Téléchargeable : numéro, date et heure,
    centre, gouvernorat, matricule fiscal,
    trimestre, échéance, mention hors délai,
    pièces avec leur empreinte, quantité
    acceptée, prime estimée, quantités et
    montants facturés et payés
    DOS15
    Vérification des pièces par IA (aide au
    contrôle)
    Par pièce : « Concordant », « Écart » ou «
    Illisible » ; tolérances 1 DT ou 0,5 % et 1 L
    ou 0,5 % ; virements additionnés et
    dédoublonnés ; écart virements −
    factures sur le trimestre ; une lecture
    CRDA ou DGPA remplace l'auto-contrôle
    du centre
    ID Règle Résultat attendu
    DOS16
    Liste des dossiers (CRDA, DGPA) Indicateurs : déposés sur centres, à
    instruire, complets, montant approuvé ;
    filtres trimestre, gouvernorat (DGPA),
    statut ; colonnes centre, gouvernorat,
    statut, dépôt, pièces, accepté, prime,
    lecture IA, anomalies ; bouton «
    Examiner »
    DOS17
    Instruction CRDA d'un dossier déposé
    sans décision DGPA : membres, date
    de la commission (au plus aujourd'hui),
    observations
    « Déclarer complet » : « Dossier déclaré
    complet et transmis à la DGPA. » ; PV n°
    PV-CRDA/Sfax/2026-T3/CL0105
    DOS18
    Déclarer incomplet Sans observation : « Précisez les pièces
    manquantes ou les incohérences dans
    les observations. » ; avec : « Dossier
    déclaré incomplet : le centre peut le
    compléter. »
    Page 29 of 44
    ID Règle Résultat attendu
    DOS19
    Dossier incomplet côté centre Pièces modifiables ; bouton « Redéposer
    le dossier complété » ; nouveau numéro
    …/2
    DOS20
    Décision DGPA sans avis CRDA «
    complet »
    Bandeau « Le CRDA n'a pas encore
    déclaré ce dossier complet. Une
    décision reste possible mais sera
    enregistrée sans avis régional. »
    DOS21
    Anomalie bloquante non traitée sur le
    trimestre
    « Décision bloquée : 2 anomalie(s) non
    résolue(s) sur le trimestre. » ; «
    Approuver » inactif ; « Rejeter » reste
    possible
    DOS22
    Approbation Montant retenu proposé = accepté ×
    0,115 ; « Dossier approuvé. » ; état «
    Approuvé — X DT » ; décision n° DECDGPA/2026-T3/CL0105
    DOS23
    Rejet Sans observation : « Indiquez le motif du
    rejet dans les observations. » ; avec : «
    Dossier rejeté. » ; montant 0
    DOS24
    Versement : montant, date, n° d'ordre,
    RIB facultatif
    Montant nul ou supérieur au reste : «
    Montant invalide ou supérieur au reste à
    verser. » ; sans référence : « Saisissez la
    référence de paiement. » ; RIB mal formé
    : « Le RIB doit comporter 20 chiffres. » ;
    valide : « Versement de 5 000,0 DT
    enregistré. »
    DOS25
    Dernier versement qui solde le
    montant
    « … enregistré : dossier soldé. » ; état
    Payé ; plus de formulaire de versement
    DOS26
    Documents officiels « PV de la commission » après
    instruction, « Décision » après décision,
    téléchargeables
    DOS27
    Piste d'audit Événements datés : pièce ajoutée (avec
    empreinte), dépôt, instruction, décision,
    versement, anomalie résolue ; le plus
    récent en premier
    Page 30 of 44
11. Écrans de pilotage
    Ces écrans ne créent pas de données de collecte : ils les agrègent pour le CRDA (son
    gouvernorat) et la DGPA (national). Les tests portent sur les calculs, les filtres, les règles
    d'affichage et les fichiers produits.
    ID Règle Résultat attendu
    DOS28
    Dossier pré-rempli Par mois : accepté au centre, expédié,
    reçu à l'usine, validé (base éligible),
    prime, source ; total du trimestre
    DOS29
    Anomalies du trimestre Liste des alertes bloquantes ; « Traiter »
    pour CRDA et DGPA ; le centre voit « À
    traiter » ou « Résolue » ; une alerte
    traitée à la clôture mensuelle apparaît
    résolue
    ID Règle Résultat attendu
    ANA01
    Qualité & lots : indicateurs sur 30 jours Part des séances renseignées en qualité
    (température, acidité, densité) ; séances
    non conformes ; volume rejeté à l'usine ;
    antibiotiques positifs ; lots en litige
    ANA02
    Rejets par motif Motifs codés de l'usine et « Refus au
    centre », du plus grand au plus petit.
    Vide : « Aucun rejet sur la période. »
    ANA03
    Qualité par centre Séances, part renseignée, acidité et
    température moyennes, non conformes,
    rejeté à l'usine
    ANA04
    Traçabilité des lots (bon = lot),
    recherche par bon ou centre, 150
    lignes au plus
    État : « En attente de l'unité », « Litige
    ouvert », « Rejeté » (rien accepté), « Non
    conforme » (antibiotiques ou mouillage),
    « Rejet partiel », « Écart chargé / reçu » (>
    1 %), « Conforme »
    Page 31 of 44
    ID Règle Résultat attendu
    ANA05
    Paiements & finances : année en cours
    et deux précédentes
    Subvention approuvée, versée (% de
    l'approuvé), reste à verser,
    consommation budgétaire (versé /
    budget) ou « budget à saisir
    (Paramètres) », paiements producteurs
    et part bancarisée ; tableau par
    trimestre ; restes à verser avec «
    Examiner » ; paiements producteurs par
    mois ; rapprochement financier (PAY-07)
    ANA06
    Export interopérable JSON « Export interopérable généré. » ;
    référentiels, transactions, qualité,
    finance, alertes ; aucun nom, CIN,
    téléphone ni RIB de producteur
    ANA07
    Observatoire : indicateurs Production ; collecte et taux de captage
    ; cheptel et rendement par vache ;
    subvention versée et millimes par litre
    collecté ; part bancarisée. Carte des
    indicateurs (DGPA) ; tableau par
    gouvernorat
    ANA08
    Observatoire : saisie par module
    (production et cheptel, fourrage et
    prix, sanitaire, financement)
    CRDA : son gouvernorat seulement,
    bouton « Transmettre à la DGPA ». DGPA
    : tous les gouvernorats, « Enregistrer ». «
    Données de l'observatoire enregistrées.
    » ; la valeur de la DGPA fait foi ; la DGPA
    voit « proposé CRDA »
    ANA09
    Données ouvertes Fichier Excel par gouvernorat ; « Fichier
    de données ouvertes généré. »
    ANA10
    Analyses : indicateurs annuels Cumul de l'année ; cumul de l'année
    précédente sur la même période ;
    variation en % sur les mois comparables
    ; taux de collecte = cumul / (production
    estimée × mois disponibles / 12), sinon «
    Production estimée à renseigner
    (Paramètres) »
    Page 32 of 44
    ID Règle Résultat attendu
    ANA-11 Analyses : graphiques Comparaison mensuelle avec la source
    de chaque mois ; saisonnalité si au moins
    10 mois sur une année, sinon « Il faut au
    moins dix mois de données sur une
    même année pour établir le profil
    saisonnier. » ; carte : centres actifs,
    collecte du dernier mois disponible,
    couverture du plan directeur (sans
    objectif : « Objectifs du plan directeur
    non renseignés. »)
    ANA12
    Export Excel mensuel (24 derniers
    mois)
    Feuilles Centres (sous-totaux par
    gouvernorat, total), Gouvernorats (état
    de validation CRDA), National pour la
    DGPA seulement (collecté, usiné, écart,
    prime estimée, validation nationale) ;
    fichier collecte_usine_2026-
    11_national.xlsx ou …\_Sfax.xlsx ; « Le
    fichier vous a été proposé au
    téléchargement. »
    ANA13
    Export Excel annuel (4 dernières
    années)
    Centres et gouvernorats sur 12 mois,
    collecté et usiné ; feuille de synthèse par
    mois avec sa source
    ANA14
    Téléchargement refusé ou
    indisponible
    « Téléchargement annulé. » ou « Le
    téléchargement n'est pas disponible
    dans cette vue. »
    ANA15
    Exploitations & troupeaux (DGPA,
    CRDA, superviseur)
    Indicateurs, filtre par centre, tableau et
    journal des consultations du module
    éleveur (section 9) ; données sensibles
    masquées
    ANA16
    Bilan du pilote : période Du début du pilote (ou 30 jours en
    arrière) à la veille, 180 jours au plus ; sans
    périmètre pilote : tous les centres, avec
    la mention
    Page 33 of 44
12. Paramètres et historique
    Seule la DGPA modifie les paramètres ; chaque paramètre change un comportement
    testable ailleurs, indiqué dans la colonne Résultat attendu.
    ID Règle Résultat attendu
    ANA17
    Bilan du pilote : quatre indicateurs Utilisation (séances déclarées /
    attendues ; réception par l'unité en %
    des jours expédiés) ; qualité des
    données (journées-centre cohérentes /
    comparées) ; taux d'anomalie (alertes
    hors kyc pour 100 séances) ; délai dépôt
    → décision et dépôt → instruction, avec
    la référence d'avant la plateforme ; détail
    par centre ; nature des écarts
    ANA18
    Périmètre du pilote (DGPA) : centres,
    début (au plus aujourd'hui), délai de
    référence
    « Périmètre pilote enregistré : 4
    centre(s). » ; début futur : « La date ne
    peut pas être postérieure à aujourd'hui.
    »
    ID Règle Résultat attendu
    PAR01
    Seuils des alertes (15) : hausse, écart
    minimal de hausse, litres par éleveur
    min et max, jours identiques, écart
    significatif, jours d'écart sur 7, jours
    sans déclaration, température max,
    acidité min et max, tolérance chargé /
    reçu, densité min et max, litres par
    vache max
    Une valeur vide, nulle ou négative
    reprend la valeur par défaut ; les alertes
    des mois ouverts sont recalculées (ALT09) ; les seuils en vigueur s'affichent en
    bas de la page Alertes
    PAR02
    Qualité à chaque séance : Obligatoire
    ou Facultative
    Change DEC-07 et IMP-03
    PAR03
    Budget de la prime pour l'année en
    cours et la suivante (DT)
    Alimente la consommation budgétaire
    (ANA-05)
    Page 34 of 44
    ID Règle Résultat attendu
    PAR04
    Production nationale estimée (année en
    cours et précédente) ; production par
    gouvernorat (année en cours)
    Alimente le taux de collecte (ANA-10)
    et l'observatoire
    PAR05
    Plan directeur par gouvernorat :
    centres cible, capacité cible
    Alimente la carte de couverture (ANA11)
    PAR06
    Enregistrement « Paramètres enregistrés. » ; boutons
    inactifs pour le contrôleur et en aperçu
    PAR07
    Import de l'historique : modèle « Télécharger le modèle » → « Le modèle
    vous a été proposé au téléchargement.
    » ; colonnes Code, Année, Mois,
    Collecté, Usiné
    PAR08
    Colonnes obligatoires absentes « Colonnes introuvables. La première
    feuille doit contenir les en-têtes Code,
    Année, Mois et Collecté. »
    PAR09
    Lignes de l'historique Ignorées si code absent, année hors
    2000–2100, mois hors 1–12 ou collecté
    négatif. Résumé « 240 lignes valides ·
    années : 2024, 2025 · 3 lignes ignorées
    (incomplètes). » ; codes inconnus du
    référentiel listés (8 au plus) mais
    importés : « 2 codes absents du
    référentiel : CL9999, CL9998 »
    PAR10
    Import confirmé « Importer 240 lignes » → « 240 lignes
    importées. » ; fusion avec l'historique
    existant, mois par mois et centre par
    centre ; « Historique disponible : 2024,
    2025 »
    PAR-11 Utilisation de l'historique Source « Historique importé » pour un
    mois sans validation (VAL-14) ;
    comparaison avec l'année précédente ;
    exports annuels
    Page 35 of 44
13. Exigences transverses
    Ces règles valent sur tous les écrans ; un test de chaque parcours de la section 14 doit en
    vérifier au moins une.
    ID Règle Résultat attendu
    TRA-01 Bascule de langue Bouton « ةيبرعلا « ou « Français » ; tous les textes
    traduits ; en arabe, mise en page de droite à
    gauche, nombres et montants en chiffres latins ;
    le choix est retrouvé à la réouverture
    TRA02
    En-tête et pied de page En-tête officiel bilingue (République Tunisienne,
    Ministère, DGPA, logo, nom de la plateforme) ;
    pied de page avec conception, références
    juridiques et protection des données
    TRA-03 Dates et nombres Horloge à l'heure de Tunis ; dates JJ/MM/AAAA ;
    nombres à la française (espace pour les milliers,
    virgule décimale) ; « aujourd'hui » = date du jour à
    Tunis
    TRA04
    Mise à jour en direct Une saisie faite par un autre compte apparaît
    sans recharger la page ; un formulaire en cours de
    saisie garde ses valeurs
    TRA05
    Lecture seule Contrôleur et aperçus DGPA : tous les boutons
    d'action inactifs ; toute requête d'écriture
    refusée
    TRA06
    Erreurs d'écriture Droits : « Écriture refusée : votre niveau d'accès
    ne le permet pas. » ; capacité : « La base a atteint
    sa capacité. Contactez l'administrateur. » ; trop de
    requêtes : « Trop d'écritures simultanées.
    Réessayez dans quelques secondes. » ; autre : «
    L'enregistrement n'a pas abouti. Réessayez. »
    TRA-07 Base indisponible Pendant la connexion : « Connexion à la base de la
    plateforme… » ; en cas d'échec : « Base de la
    plateforme indisponible dans cette vue. »
    Page 36 of 44
14. Parcours de bout en bout
    Vingt-deux parcours couvrent l'ensemble des exigences ; huit sont prioritaires (P1) parce
    qu'ils touchent l'argent, la clôture des mois ou les droits d'accès. Chaque parcours
    enchaîne plusieurs comptes et doit être joué avec ses propres données.
    ID Règle Résultat attendu
    TRA08
    Traçabilité Toute saisie est datée et attribuée à un compte ;
    une correction crée un ajustement qui garde la
    valeur initiale ; une décision garde son auteur ;
    aucune donnée déclarée n'est supprimée sans
    trace
    TRA09
    Auteurs affichés Nom de la personne (validation, décision,
    rattachement), sinon « Compte »
    TRA-10 Reprise de session La dernière page et le dernier espace choisis sont
    retrouvés après rechargement
    TRA-11 Pages d'information Cadre réglementaire : prime de 115 millimes par
    litre, imputation chapitre 11810, délai de dépôt de
    3 mois, liste des textes, circuit du dossier en 6
    étapes. Modèle opérationnel : trajectoire V1 à V5
    et compléments du sprint A
    TRA-12 Écran étroit (moins de 880
    px)
    Menu en barre horizontale défilante ; tableaux
    défilant horizontalement ; aucun contenu coupé
    TRA-13 Mois anciens Les mois sortis de la fenêtre courante (3 mois)
    sont relus pour la prime, le dossier et le bilan du
    pilote ; mention « Archives relues et intégrées au
    calcul : … »
    ID Parcours Comptes Enchaînement Exigences
    couvertes
    Priorité
    E2E01
    Ouverture d'un
    compte
    Nouveau compte,
    DGPA
    Demande d'accès →
    refus → nouvelle
    demande →
    rattachement → menus
    du rôle
    ACC-01 à ACC-08 P1
    Page 37 of 44
    ID Parcours Comptes Enchaînement Exigences
    couvertes
    Priorité
    E2E02
    Journée nominale Collecteur, centre,
    unité, superviseur,
    CRDA
    Scan de 3 producteurs
    matin et soir → le centre
    déclare les deux
    séances depuis
    l'encadré → expédition
    d'un bon → réception
    validée → à J+1,
    rapprochement «
    Concordant » → visa du
    superviseur
    COL-01, COL-05,
    DEC-02, EXP-01,
    REC-03, PIL-10, PIL13 à PIL-16
    P1
    E2E03
    Journée avec
    écarts
    Centre, unité,
    CRDA, DGPA
    Reçu inférieur de 1,6 %
    puis de 6 % ; refus
    partiel motivé ;
    antibiotiques positifs ;
    bon non réceptionné
    depuis 2 jours → alertes
    visibles ;
    rapprochement « À
    vérifier » et « Écart >
    seuil »
    REC-07 à REC-09,
    ALT-17 à ALT-19, PIL16
    P2
    E2E04
    Erreurs de saisie
    du centre
    Centre Quantité nulle, date
    future, capacité + 20 %,
    refus sans motif, qualité
    manquante, variation
    sans justification, bon
    en double, expédition
    au-delà du stock
    DEC-03 à DEC-08,
    EXP-02 à EXP-05
    P2
    E2E05
    Correction tracée Centre, DGPA Séance déclarée puis
    corrigée sans motif
    (refus), puis avec motif
    → « Ajusté ×1 » → journal
    des ajustements
    DEC-09, DEC-10,
    PIL-17, TRA-08
    P2
    E2E06
    Clôture mensuelle
    nominale
    CRDA, centre,
    DGPA
    Mois M-1 sans alerte
    bloquante → validation
    CRDA → le centre ne
    peut plus saisir sur M-1
    → validation nationale →
    export avec « Validé
    national »
    VAL-01 à VAL-03,
    VAL-10, VAL-13,
    VAL-14, ANA-12
    P1
    Page 38 of 44
    ID Parcours Comptes Enchaînement Exigences
    couvertes
    Priorité
    E2E07
    Clôture bloquée
    puis débloquée
    CRDA, unité, DGPA Alerte capacite ouverte
    → validation CRDA
    refusée → traitement
    avec motif de 14 puis 15
    caractères → validation ;
    réception tardive à 6 %
    → national refusé →
    traitement DGPA →
    national validé
    VAL-04, VAL-11, ALT04 à ALT-06
    P1
    E2E08
    Annulation et
    réouverture
    CRDA, centre,
    DGPA
    Validation CRDA →
    annulation → correction
    par le centre →
    revalidation → national
    → annulation impossible
    → réouverture →
    annulation possible
    VAL-06, VAL-07,
    VAL-12
    P2
    E2E09
    National avec
    gouvernorats non
    validés
    DGPA 2 gouvernorats non
    validés → message →
    validation → source «
    DGPA » pour ces deux
    gouvernorats
    VAL-08, VAL-09 P2
    E2E10
    Dossier trimestriel
    jusqu'au paiement
    Centre, CRDA,
    DGPA
    Pièces des 3 mois →
    contrôles « Conforme »
    → dépôt et accusé →
    incomplet →
    complément et redépôt
    (n° …/2) → complet
    avec PV → approbation
    → 2 versements → «
    Payé » → PV et décision
    téléchargés → piste
    d'audit complète
    DOS-01 à DOS-28 P1
    E2E11
    Dossier avec
    anomalie
    Centre, CRDA,
    DGPA
    Anomalie bloquante sur
    le trimestre →
    approbation impossible
    → rejet possible ; ou
    traitement →
    approbation
    DOS-21, DOS-23,
    DOS-29, ALT-04
    P1
    E2E12
    Dossier hors délai Centre, DGPA Dépôt après l'échéance
    → avertissement →
    pastille « Hors délai »
    dans la liste et l'accusé
    DOS-03, DOS-13,
    DOS-14
    P2
    Page 39 of 44
    ID Parcours Comptes Enchaînement Exigences
    couvertes
    Priorité
    E2E13
    Prime et éligibilité DGPA, CRDA Centres à 98,0 %, 97,9
    %, 90,0 %, 89,9 % de
    complétude ; centre
    sans réception ; centre
    suspendu exclu
    PRI-01 à PRI-06 P1
    E2E14
    Cycle de vie d'un
    centre
    DGPA, centre Suspension (déclaration
    refusée, hors prime) →
    levée → radiation →
    réintégration ; ajout
    d'un centre, codes
    existants
    REF-01 à REF-14 P2
    E2E15
    Producteur de
    bout en bout
    Centre, collecteur,
    CRDA
    Création, carte,
    livraisons, paiement
    mensuel,
    rapprochement ;
    affichage en clair tracé ;
    réémission (ancienne
    carte refusée) ;
    désactivation (scan
    refusé)
    PRD-01 à PRD-08,
    COL-01 à COL-03,
    PAY-01 à PAY-07
    P2
    E2E16
    Collecte hors ligne Collecteur, centre Coupure du réseau → 12
    livraisons gardées →
    retour du réseau →
    synchronisation → total
    visible au centre
    COL-04, COL-05 P2
    E2E17
    Imports Centre, unité,
    DGPA
    Gabarit de séances,
    réceptions,
    producteurs, historique
    : fichiers valides,
    colonnes manquantes,
    lignes rejetées,
    doublons
    IMP-01 à IMP-06,
    REC-14, REC-15,
    PRD-09, PAR-07 à
    PAR-10
    P2
    E2E18
    Contrôle des droits Les 8 profils Chaque profil tente une
    action hors rôle ou hors
    périmètre (CRDA de
    Sfax sur Béja, centre sur
    un autre centre, unité
    sur une autre unité,
    contrôleur, aperçu), par
    l'écran et par requête
    directe
    ACC-12 à ACC-18,
    ALT-07, VAL-15,
    VAL-16, TRA-05
    P1
    Page 40 of 44
15. Jeu de données de test
    Un jeu minimal de 5 centres, 2 unités, 13 comptes et 5 producteurs suffit à jouer tous les
    parcours. Toutes les données sont fictives ; chaque exécution ajoute un suffixe unique
    aux éléments qu'elle crée (par exemple BL-R0412-0001).
    Référentiel
    ID Parcours Comptes Enchaînement Exigences
    couvertes
    Priorité
    E2E19
    Paramètres DGPA, centre Température max 8 → 7
    °C : mois ouvert
    recalculé, mois validé
    inchangé ; qualité
    facultative : séance
    sans qualité acceptée
    PAR-01, PAR-02,
    ALT-09
    P2
    E2E20
    Pilotage et
    observatoire
    CRDA, DGPA Proposition CRDA →
    valeur DGPA qui fait foi ;
    finances et restes à
    verser ; données
    ouvertes ; périmètre et
    bilan du pilote
    ANA-05 à ANA-09,
    ANA-16 à ANA-18
    P2
    E2E21
    Interface en arabe Centre, CRDA Bascule en arabe →
    déclaration → validation
    → export ; langue
    retrouvée après
    rechargement
    TRA-01, TRA-03,
    TRA-10
    P2
    E2E22
    Changement de
    rattachement
    DGPA, centre Compte déplacé de
    CL0105 vers CL0108 au
    1er du mois : ses
    séances passées
    restent comptées pour
    CL0105, les nouvelles
    ne valent que pour
    CL0108
    ACC-09, ACC-10,
    ACC-12
    P2
    Élément Gouvernorat Caractéristiques Sert à
    CL0105 « Centre
    test Sfax 1 »
    Sfax Actif, capacité 3 000 L Parcours nominaux, capacité,
    dossier
    Page 41 of 44
    Comptes
    Élément Gouvernorat Caractéristiques Sert à
    CL0108 « Centre
    test Sfax 2 »
    Sfax Actif, capacité non
    renseignée
    Bon d'un autre centre,
    changement de
    rattachement, pas de
    plafond
    CL0212 « Centre
    test Béja 1 »
    Béja Actif, capacité 2 000 L Hors périmètre du CRDA de
    Sfax, CIN en double
    CL0300 « Centre
    test sans compte »
    Sfax Actif, aucun compte
    rattaché
    Pas d'alerte silence (D2)
    CL0400 « Centre
    test radié »
    Béja Radié Code existant (REF-13),
    réintégration
    U01 « Unité test
    Sfax »
    Sfax Unité de
    transformation
    Réceptions
    U02 « Unité test
    Béja »
    Béja Unité de
    transformation
    Hors périmètre de U01
    Compte Rôle Périmètre Date d'effet
    dgpa.test DGPA (éditeur de la plateforme) National —
    crda.sfax CRDA Sfax 1er du mois
    M-3
    crda.beja CRDA Béja 1er du mois
    M-3
    centre.0105 Centre de collecte CL0105 1er du mois
    M-3
    centre.0108 Centre de collecte CL0108 1er du mois
    M-3
    centre.0212 Centre de collecte CL0212 1er du mois
    M-3
    collecteur.0105 Collecteur CL0105 1er du mois
    M-3
    Page 42 of 44
    Producteurs
    Historiques à préparer
    CL0105 : au moins 10 séances du matin proches de 1 000 L sur les 14 derniers jours
    (hausse, variation, chiffre répété).
    Mois M-1 complet pour CL0105 et CL0212 : deux séances par jour, expéditions et
    réceptions concordantes (clôture nominale).
    Complétude du trimestre : sur un trimestre de 92 jours (184 séances), 3 séances
    manquantes = 98,4 % (éligible), 4 = 97,8 % (sous réserve), 18 = 90,2 % (sous réserve),
    19 = 89,7 % (non éligible). Les bornes exactes 98,0 % et 90,0 % se testent sur un
    trimestre en cours de 50 jours écoulés (100 séances : 98 et 90 déclarées).
    Fichiers
    Compte Rôle Périmètre Date d'effet
    superviseur.0105 Superviseur de centre CL0105 1er du mois
    M-3
    unite.u01 Unité de transformation U01 1er du mois
    M-3
    unite.u02 Unité de transformation U02 1er du mois
    M-3
    controleur.test Contrôleur Ministère National 1er du mois
    M-3
    nouveau.compte Aucun — —
    lecture.seule Centre de collecte, sans droit d'écriture
    sur la plateforme
    CL0105 1er du mois
    M-3
    Identifiant Nom (fictif) CIN Vaches Paiement Statut
    P-CL0105-0001 Ben Salah Ali 01234567 6 Virement, RIB 20 chiffres Actif
    P-CL0105-0002 Trabelsi Mouna 07654321 12 Chèque Actif
    P-CL0105-0003 Gharbi Hedi 05556667 4 Espèces Actif
    P-CL0105-0004 Jlassi Samir 03334445 3 Espèces Inactif
    P-CL0212-0001 Ben Salah Ali 01234567 6 Espèces Actif (CIN en double)
    Page 43 of 44
    Règles d'exécution
    Dates exprimées en relatif (J, J-1, M-1, trimestre précédent), à l'heure de Tunis.
    Les comptes et le référentiel sont partagés ; les séances, bons, pièces et paiements
    sont créés par chaque test, avec son suffixe.
    Les parcours qui valident un mois (E2E-06 à E2E-09) utilisent chacun un mois ou un
    gouvernorat distinct, ou s'exécutent en série.
    Fichier Contenu
    Pièces du dossier 3 factures PDF de moins de 1 Mo, 3 relevés
    bancaires PDF, 1 PDF de 1,2 Mo (refus), 1 fichier
    .docx (format refusé), 1 photo JPEG de 3 Mo
    (compressée)
    Gabarit de séances 28 lignes valides, 2 séances déjà déclarées, 1 ligne
    par motif de rejet d'IMP-03
    Gabarit de réceptions 12 lignes valides, 1 ligne par motif de rejet de REC15
    Référentiel producteurs 85 lignes dont 12 CIN déjà connues et 3 lignes
    invalides
    Historique mensuel 240 lignes sur deux années, 3 lignes incomplètes, 2
    codes inconnus
    Page 44 of 44

TRACE-LAIT — COMPTES DE TEST UAT

🌐 Lien UAT : https://trace-lait.wall-street.cloud/trace-lait/
ℹ️ TOTP désactivé sur cet environnement UAT : connexion par mot de passe uniquement.

━━━━━━━━━━━━━━━━━━
🏛️ NATIONAL

1. ADMIN_IT — National (TOTP prévu)
   👤 medadmin
   🔑 8o1QVtnREAyRz4AF
   📝 Administrateur IT : Comptes, Design System, et tous les écrans via le sélecteur Espace

2. DGPA — National (TOTP prévu)
   👤 dgpa.validateur
   🔑 ZxWXNtmpBdqsCHKk
   📝 DGPA : gestion des comptes, invitations, rattachements, validation nationale, renvoi au CRDA, réouverture, Paramètres, Alertes

3. CONTROLEUR — National (TOTP prévu)
   👤 controleur.ministere
   🔑 H7GOBdwC7EYdJe21
   📝 Contrôleur : écrans régionaux/nationaux et Alertes en lecture seule

━━━━━━━━━━━━━━━━━━
🗺️ CRDA (RÉGIONAL)

4. CRDA Béja — Gouvernorat TN-31 (TOTP prévu)
   👤crda.beja`
   🔑 RB12MKMz9A2o8Eby
   📝 Validation régionale (par centre et globale), corrections, Alertes du gouvernorat

5. CRDA Sfax — Gouvernorat TN-61
   👤crda.sfax`
   🔑 vIvnLDOaBy9mEE1H
   📝 Second gouvernorat pour les tests de périmètre (un CRDA ne voit pas Béja)

━━━━━━━━━━━━━━━━━━
🥛 CENTRES DE COLLECTE

6. Centre Béja Nord — Centre CL0234 (TN-31)
   👤centre.cl0234`
🔑uTDTGkFZzGTzNZem`
   📝 Séances (Web/Import/API), ajustements, expéditions vers UT-03

7. Centre Nefza (Béja) — Centre CL0236 (TN-31)
   👤centre.cl0236`
🔑hPTjd2dDcunWB9lz`
   📝 Second centre du même gouvernorat que CL0234 (tests de cloisonnement entre centres)

8. Centre Sfax — Centre CL0910 (TN-61)
   👤centre.cl0910`
🔑YtQbNIXxACJte2fx`
   📝 Séances et expéditions vers UT-04 (second centre, autre gouvernorat que Béja)

9. Centre Le Kef — Centre CL0110 (TN-23)
   👤centre.cl0110`
🔑ioSuQAjser12opr9`
   📝 Expéditions vers UT-02, troisième gouvernorat

━━━━━━━━━━━━━━━━━━
🏭 UNITÉS 10. Unité Béja* — Unité UT-03
👤unite.ut03`
🔑A8mfwzJgiRiopjZf`
📝 Réceptions, rapprochement BL, litiges, ajustements, import Canal 2 11. Unité Le Kef* — Unité UT-02
unite.ut022`
🔑NINzJRjlrPH3JbYR`
📝 Réceptions des centres du Kef (cloisonnement entre unités) 12. Unité Sfax\* — Unité UT-04
unite.ut044`
🔑sWSLFMeek0e8XFkM`
📝 Réceptions des centres de Sfax (cloisonnement entre unités)

━━━━━━━━━━━━━━━━━━
🆕 COMPTES NON RATTACHÉS 13. Compte non rattaché*
compte.nouveauu`
🔑04yvPVQlzf3bGgMR`
📝 Demande d'accès, puis rattachement dans Comptes 14. Compte non rattaché*
compte.nouveau22`
🔑ObJkK19SjFSXoCuS`
📝 Un compte par test parallèle 15. Compte non rattaché\*
compte.nouveau33`
🔑LTzvSvavp6GQu65w`
📝 Un compte par test parallèle

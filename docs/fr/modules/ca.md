# Module Autorité de certification

[Documentation](../README.md) · [Tous les modules](../README.md#modules) · [English](../../en/modules/ca.md) · **Français**

PKI de test pour équiper un banc sans OpenSSL : certificats pour OPC UA, Modbus/TCP Security, MQTT,
HTTPS, Syslog TLS, ou pour des équipements réels.

- **Autorités** : racine auto-signée, ou intermédiaire signée par une racine (longueur de chemin 0).
  Nom complet de l'autorité, repris comme émetteur
  des certificats qu'elle signe : nom commun (CN), organisation (O), unité (OU), pays (C), région
  (ST), ville (L) et adresse e-mail (E). Une intermédiaire reprend les champs de son autorité
  parente (hors CN), modifiables.
- **Algorithmes de clé** (autorités et certificats émis), en trois groupes :
  - *post-quantique (CNSA 2.0)* : **ML-DSA-87** (FIPS 204). Encore peu accepté
    par les équipements, navigateurs et piles OPC UA ou Modbus/TCP Security : pour les essais
    post-quantiques ;
  - *classique, admis pendant la transition (CNSA 1.0)* : **ECDSA P-384** (choix par défaut),
    **RSA 3072** et **RSA 4096**, signatures en SHA-384 ;
  - *compatibilité, à remplacer* : ECDSA P-256 et RSA 2048 (signatures en SHA-256), pour les
    équipements qui n'acceptent rien d'autre ; les autorités qui en utilisent portent le badge
    *Clé à remplacer*.

  Un certificat final ML-DSA n'a que l'usage de clé *signature numérique*.
- **Import d'une autorité existante** :
  - certificat et clé privée, PEM ou DER (clé PEM, chiffrée ou non) ;
  - **certificat seul**, quand la clé privée n'est pas disponible : l'autorité est importée en
    lecture seule (badge *Sans clé*). Elle sert de chaîne de confiance (export du certificat et de
    la chaîne, rattachement des intermédiaires) mais ne peut ni émettre, ni signer de demande, ni
    publier de CRL. Réimporter le même certificat avec sa clé l'active ;
  - **fichier PKCS#12** (.p12 / .pfx) protégé par mot de passe, tel qu'exporté par Windows, TIA
    Portal, OpenSSL ou Java : formats actuels (PBES2 AES, 3DES) et anciens (PBE 3DES, RC2-40),
    intégrité vérifiée (un mot de passe faux est signalé). L'autorité de la clé est importée ; les
    autres autorités du fichier (chaîne) peuvent l'être aussi, sans clé.

  Une autorité importée est rattachée à son émetteur s'il est déjà présent, et une racine importée
  après ses intermédiaires leur est rattachée.
- **Import d'un certificat déjà signé** (serveur, client, équipement…), par le même dialogue
  (bouton *Importer* des autorités ou des certificats émis) : certificat PEM ou DER avec sa clé
  privée facultative, ou fichier PKCS#12. Le certificat est rangé parmi les certificats émis de son
  autorité émettrice (badge *importé*), reconnue par son nom et sa signature : elle doit être
  présente, ou suivre le certificat dans le texte ou le fichier (chaîne), auquel cas elle est
  importée sans clé. Le profil est déduit des usages du certificat. Sans clé, le certificat est
  rangé seul (export du certificat et de la chaîne) ; le réimporter avec sa clé la lui ajoute. Si
  l'autorité a sa clé, le certificat importé peut être révoqué et figure dans sa CRL.
- **Émission** avec une nouvelle clé, par profil : serveur TLS, client TLS, serveur et client,
  **application OPC UA** (URI d'application obligatoire, usages de clé exigés par les politiques de
  sécurité OPC UA) et **Modbus/TCP Security** (rôle du client dans l'extension
  `1.3.6.1.4.1.50316.802.1`, lu par le serveur Modbus). Noms alternatifs DNS, IP et URI (noms de ce
  PC ajoutés en un clic) ; validité bornée par celle de l'autorité.
- **Signature d'une demande (CSR PKCS#10)** générée par un équipement : sujet, clé et noms
  alternatifs de la demande (complétés par ceux saisis) ; la clé privée reste sur l'équipement.
- **Révocation** avec motif et **liste de révocation** (CRL v2 avec numéro de CRL, valable 30 jours,
  en-tête PEM standard `X509 CRL`, régénérée à chaque révocation ou à la demande).
- **Export** : certificat (PEM, DER), certificat et chaîne jusqu'à la racine (PEM), clé privée (PEM
  PKCS#8), **PKCS#12** (.p12 / .pfx) protégé par mot de passe avec les paramètres d'OpenSSL 3
  (PBES2 AES-256-CBC / PBKDF2-SHA256, HMAC-SHA256), CRL (PEM, DER). Détail de chaque certificat
  (champs décodés, empreintes SHA-256 / SHA-1, PEM à copier).
- **ACME, client (signataires externes)** : Sulfur obtient un certificat d'une autorité ACME
  externe, comme Certbot (Let's Encrypt, step-ca, autorité ACME d'une entreprise, serveur ACME de
  Sulfur). Comptes ACME avec adresse de contact, acceptation des conditions, rattachement à un
  compte externe (EAB) et confiance choisie pour le certificat du serveur (autorités du système,
  autorité de Sulfur, ou aucune pour les essais). Défis **HTTP-01** (Sulfur répond sur le port
  choisi, 80 pour une autorité publique) ou **DNS-01** (enregistrements TXT affichés, la commande
  attend qu'ils soient créés ; seul défi possible pour un nom joker). La clé et la demande sont
  générées par Sulfur ; l'autorité émettrice est importée sans clé et le certificat obtenu est rangé
  sous elle, avec sa clé. Renouvellement et révocation ACME depuis la liste des certificats.
- **ACME, serveur** : une autorité de Sulfur délivre des certificats en ACME (RFC 8555) à Certbot,
  acme.sh, cert-manager ou aux équipements compatibles : HTTPS (certificat signé par l'autorité,
  recréé à chaque démarrage) ou HTTP, défis HTTP-01 et DNS-01 vérifiés, ou validation automatique
  sans défi pour les essais ; par défaut, seules les clés recommandées sont acceptées (Post-Quantique
  ou Classique : ML-DSA-87, P-384, P-521, RSA 3072 ou plus ; une demande en P-256 ou RSA 2048 est
  refusée, réglage désactivable pour les équipements anciens) ; validité et profil des certificats délivrés, révocation par le compte
  ou par la clé du certificat (CRL régénérée). L'adresse de l'annuaire et un exemple de commande
  Certbot s'affichent au démarrage (Certbot doit faire confiance à l'autorité : chaîne exportée
  indiquée dans `REQUESTS_CA_BUNDLE`). Journal des requêtes.
- Stockage : `<userData>/modules/ca/authorities/<id>` (clés privées en droits 600). Les autorités ne
  font pas partie de la configuration exportée. Comptes ACME : `acme-client/accounts` (clés en
  droits 600) et `acme-server/accounts.json`.

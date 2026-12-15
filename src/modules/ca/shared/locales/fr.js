export default {
  ca: {
    name: 'Autorité de certification',
    description: 'Autorités de certification, émission et révocation de certificats X.509',
    cancel: 'Annuler',
    openFolder: 'Ouvrir le dossier',
    keyAlgorithms: {
      'ml-dsa-87': 'ML-DSA-87 (post-quantique)',
      'ecdsa-p384': 'ECDSA P-384 (recommandé)',
      'rsa-3072': 'RSA 3072, SHA-384',
      'rsa-4096': 'RSA 4096, SHA-384 (génération lente)',
      'ecdsa-p256': 'ECDSA P-256',
      'rsa-2048': 'RSA 2048, SHA-256'
    },
    keyGroups: {
      cnsa2: 'Post-Quantique',
      cnsa1: 'Classique',
      legacy: 'Compatibilité'
    },
    profiles: {
      server: 'Serveur TLS',
      client: 'Client TLS',
      serverClient: 'Serveur et client TLS',
      opcua: 'Application OPC UA',
      modbus: 'Modbus/TCP Security',
      authority: 'Autorité intermédiaire'
    },
    profileHints: {
      server:
        'Serveurs HTTPS, MQTT, Syslog TLS… : usage étendu serverAuth. Les clients vérifient les noms alternatifs (DNS, IP) par rapport à l’adresse à laquelle ils se connectent.',
      client: 'Authentification des clients (TLS mutuel) : usage étendu clientAuth.',
      serverClient: 'Authentification serveur et client (serverAuth et clientAuth).',
      opcua:
        'Certificat d’instance d’application OPC UA : l’URI d’application est obligatoire et doit être celle configurée dans l’application ; ajoutez le nom DNS et les adresses IP de la machine.',
      modbus:
        'Équipement ou client Modbus/TCP Security : serverAuth et clientAuth, et rôle du client dans l’extension 1.3.6.1.4.1.50316.802.1 (autorisation côté serveur).'
    },
    reasons: {
      unspecified: 'Non précisé',
      keyCompromise: 'Clé compromise',
      cACompromise: 'Autorité compromise',
      affiliationChanged: 'Changement d’affiliation',
      superseded: 'Remplacé',
      cessationOfOperation: 'Fin d’activité'
    },
    formats: {
      'cert-pem': 'Certificat (PEM)',
      'cert-der': 'Certificat (DER)',
      'chain-pem': 'Certificat et chaîne (PEM)',
      'key-pem': 'Clé privée (PEM, PKCS#8)',
      p12: 'PKCS#12 (.p12 / .pfx)',
      'crl-pem': 'CRL (PEM)',
      'crl-der': 'CRL (DER)'
    },
    formatHints: {
      'cert-pem': 'Fichier texte -----BEGIN CERTIFICATE----- : la plupart des serveurs et clients TLS.',
      'cert-der': 'Fichier binaire (.der) : applications OPC UA, Windows, automates et IHM.',
      'chain-pem': 'Le certificat suivi des autorités jusqu’à la racine (fullchain).',
      'key-pem': 'Clé privée non chiffrée : à garder secrète.',
      p12: 'Certificat, chaîne et clé privée protégés par un mot de passe : Windows, Java, navigateurs.'
    },
    statuses: {
      valid: 'Valide',
      expired: 'Expiré',
      revoked: 'Révoqué'
    },
    fields: {
      commonName: 'Nom commun (CN)',
      organization: 'Organisation (O)',
      organizationalUnit: 'Unité (OU)',
      country: 'Pays (C, 2 lettres)',
      state: 'Région, département (ST)',
      locality: 'Ville (L)',
      email: 'Adresse e-mail (E)',
      validityDays: 'Validité (jours)',
      keyAlgorithm: 'Algorithme de clé'
    },
    authorities: {
      title: 'Autorités ({count})',
      none: 'Aucune autorité pour l’instant : créez une autorité racine, ou importez une autorité existante (certificat avec ou sans sa clé privée, ou fichier PKCS#12). Un certificat déjà signé s’importe une fois son autorité présente.',
      create: 'Nouvelle autorité',
      import: 'Importer',
      root: 'Racine',
      intermediate: 'Intermédiaire',
      imported: 'Importée',
      noKey: 'Sans clé',
      weakKey: 'Clé à remplacer',
      issuedCount: '{count} certificat(s)'
    },
    authority: {
      view: 'Afficher',
      noKeyHint:
        'Autorité importée sans sa clé privée : elle sert de chaîne de confiance (export du certificat et de la chaîne) mais ne peut ni émettre, ni signer de demande, ni publier de liste de révocation. Réimportez-la avec sa clé privée pour l’activer.',
      export: 'Exporter',
      crl: 'Liste de révocation',
      crlInfo: 'mise à jour le {date}, prochaine mise à jour {next} · {count} révoqué(s)',
      updateCrl: 'Mettre à jour la CRL',
      updateCrlHint: 'Génère une nouvelle liste de révocation (valable 30 jours), à republier là où elle est utilisée.',
      exportCrl: 'Exporter la CRL',
      crlHint:
        'Liste de révocation signée par l’autorité, à installer avec son certificat (magasin des émetteurs OPC UA…).',
      createIntermediate: 'Autorité intermédiaire',
      remove: 'Supprimer',
      confirmRemove:
        'Supprimer l’autorité « {name} », sa clé privée et les certificats qu’elle a émis ? Cette action est définitive.'
    },
    create: {
      title: 'Nouvelle autorité de certification',
      parent: 'Signée par',
      noParent: 'Personne : autorité racine auto-signée',
      rootHint:
        'Une autorité racine se signe elle-même : installez son certificat dans les magasins de confiance des équipements et applications.',
      intermediateHint:
        'Une autorité intermédiaire est signée par son parent et n’émet que des certificats finaux (longueur de chemin 0).',
      submit: 'Créer',
      creating: 'Génération…'
    },
    import: {
      title: 'Importer un certificat',
      hint: 'Certificat d’autorité (CA) : l’autorité est ajoutée. Certificat déjà signé (serveur, client…) : il est rangé parmi les certificats émis de son autorité, qui doit être présente ou suivre le certificat (chaîne). La clé privée, si elle est fournie, doit correspondre au certificat. Fichiers PEM ou DER (.pem, .crt, .cer, .der, .key).',
      noKeyHint:
        'Sans clé privée, une autorité est importée en lecture seule (chaîne de confiance, sans émission ni signature) et un certificat déjà signé est rangé sans sa clé. Réimportez-les plus tard avec leur clé pour la leur ajouter.',
      modes: {
        pem: 'Certificat et clé',
        p12: 'Fichier PKCS#12'
      },
      p12Hint:
        'Fichier .p12 / .pfx contenant un certificat d’autorité ou un certificat déjà signé, et sa clé privée (exports de Windows, TIA Portal, OpenSSL, Java…). Formats actuels (AES) et anciens (3DES, RC2) acceptés.',
      p12File: 'Fichier PKCS#12',
      p12None: 'Aucun fichier choisi',
      p12Password: 'Mot de passe du fichier',
      p12Chain: 'Importer aussi les autres autorités du fichier (chaîne), sans leur clé',
      certificate: 'Certificat (et sa chaîne, facultative)',
      privateKey: 'Clé privée (facultative)',
      passphrase: 'Mot de passe de la clé privée (si elle est chiffrée)',
      pickFile: 'Ouvrir un fichier…',
      submit: 'Importer',
      pick: {
        certificate: 'Certificat',
        key: 'Clé privée',
        csr: 'Demande de signature de certificat',
        p12: 'Fichier PKCS#12'
      }
    },
    issue: {
      title: 'Émettre un certificat · {name}',
      modes: {
        generate: 'Nouvelle clé',
        csr: 'Signer une demande (CSR)'
      },
      profile: 'Profil',
      role: 'Rôle Modbus',
      rolePlaceholder: 'aucun',
      dns: 'Noms DNS',
      ips: 'Adresses IP',
      uris: 'URI',
      applicationUri: 'URI d’application',
      extraDns: 'Noms DNS supplémentaires',
      extraIps: 'Adresses IP supplémentaires',
      csr: 'Demande de signature de certificat (PKCS#10)',
      addHost: 'Ajouter les noms de ce PC',
      submit: 'Émettre',
      sign: 'Signer',
      issuing: 'Génération…',
      done: 'Certificat « {name} » émis',
      opcuaRsa:
        'Les politiques de sécurité OPC UA courantes (Basic256Sha256, Aes128/Aes256…) exigent une clé RSA : choisissez RSA 3072 ou 4096 (RSA 2048 si l’application l’exige), sauf si elle utilise les politiques ECC. OPC UA ne prévoit pas encore ML-DSA.',
      expiredAuthority: 'Cette autorité a expiré : elle ne peut plus émettre de certificats.'
    },
    list: {
      title: 'Certificats émis ({count})',
      none: 'Aucun certificat émis par cette autorité.',
      names: 'Noms alternatifs',
      expires: 'Expiration',
      role: 'rôle {role}',
      fromCsr: 'demande signée',
      imported: 'importé',
      importedNoKey: 'importé, sans clé',
      import: 'Importer',
      revokedOn: 'Révoqué le {date}',
      details: 'Détails',
      export: 'Exporter',
      revoke: 'Révoquer',
      confirmRemove: 'Supprimer le certificat « {name} » et sa clé privée ?'
    },
    revoke: {
      title: 'Révoquer « {name} »',
      reason: 'Motif',
      hint: 'Le certificat est ajouté à la liste de révocation de l’autorité, qui est régénérée : exportez-la de nouveau là où elle est utilisée.',
      submit: 'Révoquer'
    },
    export: {
      title: 'Exporter',
      titleOf: 'Exporter « {name} »',
      password: 'Mot de passe',
      passwordConfirm: 'Confirmer le mot de passe',
      passwordHint: 'Chiffrement PBES2 (AES-256, PBKDF2-SHA256) et intégrité SHA-256, comme OpenSSL 3.',
      keyWarning: 'Le fichier contient la clé privée : gardez-le secret.',
      saved: 'Enregistré : {path}',
      submit: 'Exporter'
    },
    details: {
      subject: 'Sujet',
      issuer: 'Émetteur',
      serial: 'Numéro de série',
      validity: 'Validité',
      validityRange: 'du {from} au {to}',
      key: 'Clé',
      type: 'Type',
      rootCa: 'Autorité',
      intermediateCa: 'Autorité intermédiaire',
      endEntity: 'Certificat final',
      keyUsages: 'Usages de la clé',
      extendedKeyUsages: 'Usages étendus',
      role: 'Rôle Modbus',
      copyPem: 'Copier le PEM',
      copied: 'Copié'
    },
    acme: {
      title: 'ACME : signataires externes et serveur',
      copy: 'Copier',
      tabs: { client: 'Client (signataires externes)', server: 'Serveur ACME' },
      client: {
        hint: 'Obtenez un certificat d’une autorité externe compatible ACME, comme le fait Certbot : Let’s Encrypt, step-ca, autorité ACME de l’entreprise, ou serveur ACME de Sulfur. L’autorité émettrice est importée sans clé, et le certificat obtenu est rangé sous elle avec sa clé.',
        accounts: 'Comptes ACME',
        noAccount: 'Aucun compte : créez-en un pour l’autorité ACME choisie.',
        newAccount: 'Nouveau compte',
        removeAccount: 'Supprimer ce compte',
        confirmRemove: 'Supprimer le compte « {name} » de Sulfur ? Il reste enregistré chez le serveur ACME.',
        account: 'Compte',
        request: 'Demander un certificat',
        dns: 'Noms DNS',
        ips: 'Adresses IP',
        challenge: 'Défi',
        challenges: {
          'http-01': 'HTTP-01 (Sulfur répond sur le port HTTP)',
          'dns-01': 'DNS-01 (enregistrement TXT à créer)'
        },
        http01Port: 'Port HTTP-01',
        http01Hint:
          'Le serveur ACME interroge http://<nom>/.well-known/acme-challenge/… : le port {port} de ce PC doit être joignable depuis lui (port 80 pour une autorité publique).',
        submit: 'Demander',
        cancel: 'Annuler',
        continueDns: 'Enregistrements créés : continuer',
        dnsRecords: 'Créez ces enregistrements TXT, attendez leur propagation, puis continuez :',
        recordName: 'Nom',
        recordValue: 'Valeur',
        result: 'Certificat obtenu (n° {serial}) et rangé sous son autorité émettrice.',
        showResult: 'Afficher',
        cancelled: 'Commande annulée',
        renew: 'Renouveler (ACME)',
        revokeAcme: 'Révoquer auprès de l’autorité ACME',
        confirmRevoke: 'Révoquer « {name} » auprès de l’autorité ACME ? Cette opération est définitive.',
        steps: {
          order: 'Commande : {names}',
          http01: 'Défis HTTP-01 servis sur le port {port}',
          dns01: '{count} enregistrement(s) TXT à créer',
          validating: 'Validation des défis par l’autorité…',
          finalize: 'Génération de la clé ({algorithm}) et finalisation',
          download: 'Téléchargement du certificat',
          done: 'Certificat obtenu (n° {serial})'
        },
        form: {
          title: 'Nouveau compte ACME',
          name: 'Nom du compte',
          directory: 'Autorité ACME',
          presets: {
            letsencrypt: 'Let’s Encrypt',
            letsencryptStaging: 'Let’s Encrypt (essais, « staging »)',
            sulfur: 'Serveur ACME de Sulfur (démarré)',
            custom: 'Autre (adresse de l’annuaire)'
          },
          directoryUrl: 'Adresse de l’annuaire (directory)',
          email: 'Adresse e-mail de contact',
          agree: 'J’accepte les conditions d’utilisation de l’autorité ACME',
          eab: 'Rattachement à un compte externe (EAB), si l’autorité l’exige',
          eabKid: 'Identifiant de clé (kid)',
          eabHmacKey: 'Clé HMAC (base64url)',
          trust: 'Certificat du serveur ACME',
          trustSystem: 'Vérifié par les autorités du système',
          trustAuthority: 'Vérifié par l’autorité « {name} » de Sulfur',
          trustInsecure: 'Non vérifié (essais seulement)',
          submit: 'Créer le compte'
        }
      },
      server: {
        hint: 'Les autorités de Sulfur délivrent des certificats en ACME : Certbot, acme.sh, cert-manager ou un équipement compatible obtiennent et renouvellent leurs certificats automatiquement.',
        authority: 'Autorité qui signe',
        host: 'Adresse d’écoute',
        port: 'Port',
        tls: 'HTTPS (certificat signé par l’autorité choisie)',
        recommendedKeys: 'Clés recommandées seulement (Post-Quantique ou Classique : refuser P-256 et RSA 2048)',
        weakKey:
          'Clé refusée : seules les clés recommandées sont acceptées (ML-DSA-87, ECDSA P-384 ou P-521, RSA 3072 ou plus). Avec Certbot : --key-type ecdsa --elliptic-curve secp384r1.',
        validation: 'Validation des demandes',
        validationModes: {
          challenges: 'Défis HTTP-01 / DNS-01 vérifiés',
          auto: 'Automatique, sans défi (essais)'
        },
        http01Port: 'Port interrogé pour HTTP-01',
        validityDays: 'Validité des certificats (jours)',
        profile: 'Profil des certificats',
        start: 'Démarrer',
        stop: 'Arrêter',
        running: 'Démarré : {url}',
        stoppedState: 'Arrêté',
        directory: 'Annuaire',
        accounts: '{count} compte(s)',
        certbot: 'Exemple avec Certbot :',
        certbotHint:
          'Certbot doit faire confiance à l’autorité : exportez sa chaîne (Exporter → Certificat et chaîne) et indiquez-la dans REQUESTS_CA_BUNDLE.',
        log: 'Journal',
        clearLog: 'Effacer',
        noLog: 'Aucune requête pour l’instant.',
        started: 'Serveur ACME démarré : {url}',
        stopped: 'Serveur ACME arrêté',
        accountCreated: 'Compte créé : {id} ({contact})',
        orderCreated: 'Commande {id} : {names} ({mode})',
        modes: { challenges: 'défis vérifiés', auto: 'validation automatique' },
        http01Status: 'réponse HTTP {status}',
        http01Mismatch: 'réponse HTTP-01 incorrecte',
        dns01Missing: 'enregistrement TXT absent ou incorrect',
        challengeValid: 'Défi {type} réussi pour {name}',
        challengeInvalid: 'Défi {type} échoué pour {name} : {error}',
        issued: 'Certificat {serial} délivré : {names}',
        revoked: 'Certificat {serial} révoqué ({reason})'
      }
    },
    errors: {
      unknownKeyAlgorithm: 'Algorithme de clé inconnu : {name}',
      keyEncrypted: 'La clé privée est chiffrée : saisissez son mot de passe',
      invalidKey: 'Clé privée illisible ({message})',
      unsupportedKey: 'Type de clé non pris en charge : {type}',
      missingCommonName: 'Saisissez le nom commun (CN)',
      invalidCountry: 'Pays : deux lettres (code ISO 3166, par exemple FR)',
      invalidEmail: 'Adresse e-mail invalide (caractères ASCII, forme nom@domaine)',
      fieldTooLong: 'Champ {field} trop long : {max} caractères au maximum',
      invalidDns: 'Nom DNS invalide : {value}',
      invalidIp: 'Adresse IP invalide : {value}',
      invalidUri: 'URI invalide : {value}',
      roleTooLong: 'Rôle trop long (127 octets au maximum)',
      invalidValidity: 'Validité : nombre entier de jours de 1 à {max}',
      unknownProfile: 'Profil inconnu : {profile}',
      opcuaNeedsUri:
        'Un certificat d’application OPC UA a besoin de son URI d’application (par exemple urn:hostname:Application)',
      invalidCsr: 'Demande de signature illisible ({message})',
      csrSignature: 'La signature de la demande est invalide',
      unknownAuthority: 'Autorité inconnue',
      parentCannotSign: 'Cette autorité ne peut pas signer une autre autorité (longueur de chemin 0)',
      invalidCertificate: 'Certificat illisible ({message})',
      notAuthority: 'Ce certificat n’est pas un certificat d’autorité (contrainte de base CA absente)',
      keyMismatch: 'La clé privée ne correspond pas au certificat',
      alreadyImported: 'Cette autorité est déjà présente',
      certificateAlreadyImported: 'Ce certificat est déjà présent',
      issuerUnknown:
        'L’autorité émettrice de ce certificat ({issuer}) est absente : importez-la d’abord, ou joignez-la au certificat (chaîne)',
      noAuthorityKey:
        'Cette autorité a été importée sans sa clé privée : elle ne peut pas signer. Réimportez-la avec sa clé.',
      acme: {
        noChain: 'Le serveur ACME n’a pas fourni la chaîne de l’autorité émettrice',
        chooseAuthority: 'Choisissez l’autorité qui signe les certificats',
        invalidPort: 'Port invalide (1 à 65535)',
        invalidValidity: 'Validité invalide (1 à 3650 jours)',
        portInUse: 'Le port {port} est déjà utilisé',
        portDenied: 'Accès au port {port} refusé',
        timeout: 'Pas de réponse de {url}',
        untrusted:
          'Certificat du serveur ACME non reconnu ({url}) : choisissez l’autorité de confiance du compte. {message}',
        unreachable: 'Serveur ACME injoignable ({url}) : {message}',
        badDirectory: 'Annuaire ACME invalide : {url}',
        noNonce: 'Le serveur ACME n’a pas fourni de jeton anti-rejeu',
        badNonce: 'Jeton anti-rejeu refusé par le serveur ACME',
        unknownAccount: 'Compte ACME inconnu',
        invalidDirectory: 'Adresse d’annuaire invalide (http:// ou https://)',
        mustAgree: 'Acceptez les conditions d’utilisation de l’autorité ACME ({url})',
        eabRequired:
          'Cette autorité exige un rattachement à un compte externe (EAB) : saisissez son identifiant et sa clé HMAC',
        noLocation: 'Réponse incomplète du serveur ACME (adresse de la ressource absente)',
        busy: 'Une commande ACME est déjà en cours',
        noIdentifier: 'Saisissez au moins un nom DNS ou une adresse IP',
        dnsForIp: 'Le défi DNS-01 ne s’applique pas aux adresses IP : choisissez HTTP-01',
        wildcardNeedsDns: 'Un nom joker (*.) exige le défi DNS-01',
        notWaiting: 'Aucune commande n’attend d’enregistrement DNS',
        noChallenge: 'L’autorité ne propose pas le défi {type} pour {name}',
        challengeFailed: 'Défi échoué pour {name} : {detail}',
        orderState: 'Commande dans l’état « {status} »',
        pollTimeout: 'L’autorité ACME n’a pas répondu à temps',
        http01Port: 'Impossible d’écouter sur le port HTTP-01 {port} ({message})',
        notAcme: 'Ce certificat n’a pas été obtenu par ACME'
      },
      p12: {
        invalid: 'Fichier PKCS#12 illisible ou endommagé',
        wrongPassword: 'Mot de passe du fichier PKCS#12 incorrect',
        unsupported: 'Algorithme du fichier PKCS#12 non pris en charge : {algorithm}',
        enveloped: 'Fichier PKCS#12 chiffré pour un destinataire (clé publique) : non pris en charge',
        empty: 'Le fichier PKCS#12 ne contient aucun certificat'
      },
      hasChildren: 'Supprimez d’abord ses {count} autorité(s) intermédiaire(s)',
      unknownCertificate: 'Certificat inconnu',
      unknownReason: 'Motif de révocation inconnu : {reason}',
      alreadyRevoked: 'Certificat déjà révoqué',
      revokedKept: 'Un certificat révoqué reste dans la liste de révocation',
      noPrivateKey: 'La clé privée de ce certificat n’est pas connue (demande signée)',
      unknownFormat: 'Format d’export inconnu : {format}',
      pemExpected: 'Fichier PEM attendu'
    }
  }
}

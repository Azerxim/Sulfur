export default {
  ca: {
    name: 'Certificate authority',
    description: 'Certificate authorities, issuance and revocation of X.509 certificates',
    cancel: 'Cancel',
    openFolder: 'Open folder',
    keyAlgorithms: {
      'ml-dsa-87': 'ML-DSA-87 (post-quantum)',
      'ecdsa-p384': 'ECDSA P-384 (recommended)',
      'rsa-3072': 'RSA 3072, SHA-384',
      'rsa-4096': 'RSA 4096, SHA-384 (slow to generate)',
      'ecdsa-p256': 'ECDSA P-256',
      'rsa-2048': 'RSA 2048, SHA-256'
    },
    keyGroups: {
      cnsa2: 'Post-Quantum',
      cnsa1: 'Classical',
      legacy: 'Compatibility'
    },
    profiles: {
      server: 'TLS server',
      client: 'TLS client',
      serverClient: 'TLS server and client',
      opcua: 'OPC UA application',
      modbus: 'Modbus/TCP Security',
      authority: 'Intermediate authority'
    },
    profileHints: {
      server:
        'HTTPS, MQTT, Syslog TLS… servers: extended key usage serverAuth. Clients check the alternative names (DNS, IP) against the address they connect to.',
      client: 'Client authentication (mutual TLS): extended key usage clientAuth.',
      serverClient: 'Both server and client authentication (serverAuth and clientAuth).',
      opcua:
        'OPC UA application instance certificate: the application URI is mandatory and must match the one configured in the application; add the DNS name and IP addresses of the host.',
      modbus:
        'Modbus/TCP Security device or client: serverAuth and clientAuth, and the role of the client in extension 1.3.6.1.4.1.50316.802.1 (authorization on the server side).'
    },
    reasons: {
      unspecified: 'Unspecified',
      keyCompromise: 'Key compromise',
      cACompromise: 'Authority compromise',
      affiliationChanged: 'Affiliation changed',
      superseded: 'Superseded',
      cessationOfOperation: 'Cessation of operation'
    },
    formats: {
      'cert-pem': 'Certificate (PEM)',
      'cert-der': 'Certificate (DER)',
      'chain-pem': 'Certificate and chain (PEM)',
      'key-pem': 'Private key (PEM, PKCS#8)',
      p12: 'PKCS#12 (.p12 / .pfx)',
      'crl-pem': 'CRL (PEM)',
      'crl-der': 'CRL (DER)'
    },
    formatHints: {
      'cert-pem': 'Text file -----BEGIN CERTIFICATE-----: most TLS servers and clients.',
      'cert-der': 'Binary file (.der): OPC UA applications, Windows, PLCs and HMIs.',
      'chain-pem': 'The certificate followed by the authorities up to the root (fullchain).',
      'key-pem': 'Unencrypted private key: keep it secret.',
      p12: 'Certificate, chain and private key protected by a password: Windows, Java, browsers.'
    },
    statuses: {
      valid: 'Valid',
      expired: 'Expired',
      revoked: 'Revoked'
    },
    fields: {
      commonName: 'Common name (CN)',
      organization: 'Organization (O)',
      organizationalUnit: 'Organizational unit (OU)',
      country: 'Country (C, 2 letters)',
      state: 'State or province (ST)',
      locality: 'Locality (L)',
      email: 'Email address (E)',
      validityDays: 'Validity (days)',
      keyAlgorithm: 'Key algorithm'
    },
    authorities: {
      title: 'Authorities ({count})',
      none: 'No authority yet: create a root authority, or import an existing one (certificate with or without its private key, or PKCS#12 file). An already signed certificate can be imported once its authority is present.',
      create: 'New authority',
      import: 'Import',
      root: 'Root',
      intermediate: 'Intermediate',
      imported: 'Imported',
      noKey: 'No key',
      weakKey: 'Key to replace',
      issuedCount: '{count} certificate(s)'
    },
    authority: {
      view: 'View',
      noKeyHint:
        'Authority imported without its private key: it serves as a chain of trust (certificate and chain export) but can neither issue, sign requests nor publish a revocation list. Import it again with its private key to enable it.',
      export: 'Export',
      crl: 'Revocation list',
      crlInfo: 'updated on {date}, next update {next} · {count} revoked',
      updateCrl: 'Update the CRL',
      updateCrlHint: 'Generates a new revocation list (valid 30 days), to be published again where it is used.',
      exportCrl: 'Export the CRL',
      crlHint: 'Revocation list signed by the authority, to install with its certificate (OPC UA issuers store…).',
      createIntermediate: 'Intermediate authority',
      remove: 'Delete',
      confirmRemove:
        'Delete the authority “{name}”, its private key and the certificates it issued? This cannot be undone.'
    },
    create: {
      title: 'New certificate authority',
      parent: 'Signed by',
      noParent: 'Nobody: self-signed root authority',
      rootHint:
        'A root authority signs itself: install its certificate in the trust stores of the devices and applications.',
      intermediateHint:
        'An intermediate authority is signed by its parent and issues end-entity certificates only (path length 0).',
      submit: 'Create',
      creating: 'Generating…'
    },
    import: {
      title: 'Import a certificate',
      hint: 'Authority certificate (CA): the authority is added. Already signed certificate (server, client…): it is filed among the issued certificates of its authority, which must be present or follow the certificate (chain). The private key, if given, must match the certificate. PEM or DER files (.pem, .crt, .cer, .der, .key).',
      noKeyHint:
        'Without a private key, an authority is imported read-only (chain of trust, no issuing or signing) and an already signed certificate is filed without its key. Import them again later with their key to add it.',
      modes: {
        pem: 'Certificate and key',
        p12: 'PKCS#12 file'
      },
      p12Hint:
        '.p12 / .pfx file holding an authority certificate or an already signed certificate, and its private key (exports from Windows, TIA Portal, OpenSSL, Java…). Current (AES) and older (3DES, RC2) formats are accepted.',
      p12File: 'PKCS#12 file',
      p12None: 'No file chosen',
      p12Password: 'File password',
      p12Chain: 'Also import the other authorities of the file (chain), without their key',
      certificate: 'Certificate (and its chain, optional)',
      privateKey: 'Private key (optional)',
      passphrase: 'Private key password (if encrypted)',
      pickFile: 'Open a file…',
      submit: 'Import',
      pick: {
        certificate: 'Certificate',
        key: 'Private key',
        csr: 'Certificate signing request',
        p12: 'PKCS#12 file'
      }
    },
    issue: {
      title: 'Issue a certificate · {name}',
      modes: {
        generate: 'New key',
        csr: 'Sign a request (CSR)'
      },
      profile: 'Profile',
      role: 'Modbus role',
      rolePlaceholder: 'none',
      dns: 'DNS names',
      ips: 'IP addresses',
      uris: 'URIs',
      applicationUri: 'Application URI',
      extraDns: 'Additional DNS names',
      extraIps: 'Additional IP addresses',
      csr: 'Certificate signing request (PKCS#10)',
      addHost: 'Add the names of this PC',
      submit: 'Issue',
      sign: 'Sign',
      issuing: 'Generating…',
      done: 'Certificate “{name}” issued',
      opcuaRsa:
        'The usual OPC UA security policies (Basic256Sha256, Aes128/Aes256…) require an RSA key: choose RSA 3072 or 4096 (RSA 2048 if the application requires it) unless it uses the ECC policies. OPC UA does not provide for ML-DSA yet.',
      expiredAuthority: 'This authority has expired: it can no longer issue certificates.'
    },
    list: {
      title: 'Issued certificates ({count})',
      none: 'No certificate issued by this authority.',
      names: 'Alternative names',
      expires: 'Expires',
      role: 'role {role}',
      fromCsr: 'signed request',
      imported: 'imported',
      importedNoKey: 'imported, without key',
      import: 'Import',
      revokedOn: 'Revoked on {date}',
      details: 'Details',
      export: 'Export',
      revoke: 'Revoke',
      confirmRemove: 'Delete the certificate “{name}” and its private key?'
    },
    revoke: {
      title: 'Revoke “{name}”',
      reason: 'Reason',
      hint: 'The certificate is added to the revocation list of the authority, which is regenerated: export it again where it is used.',
      submit: 'Revoke'
    },
    export: {
      title: 'Export',
      titleOf: 'Export “{name}”',
      password: 'Password',
      passwordConfirm: 'Confirm the password',
      passwordHint: 'PBES2 encryption (AES-256, PBKDF2-SHA256) and SHA-256 integrity, as OpenSSL 3 does.',
      keyWarning: 'The file contains the private key: keep it secret.',
      saved: 'Saved: {path}',
      submit: 'Export'
    },
    details: {
      subject: 'Subject',
      issuer: 'Issuer',
      serial: 'Serial number',
      validity: 'Validity',
      validityRange: 'from {from} to {to}',
      key: 'Key',
      type: 'Type',
      rootCa: 'Authority',
      intermediateCa: 'Intermediate authority',
      endEntity: 'End entity',
      keyUsages: 'Key usages',
      extendedKeyUsages: 'Extended key usages',
      role: 'Modbus role',
      copyPem: 'Copy PEM',
      copied: 'Copied'
    },
    acme: {
      title: 'ACME: external signers and server',
      copy: 'Copy',
      tabs: { client: 'Client (external signers)', server: 'ACME server' },
      client: {
        hint: 'Get a certificate from an external ACME authority, as Certbot does: Let’s Encrypt, step-ca, a company ACME authority, or the Sulfur ACME server. The issuing authority is imported without key, and the certificate obtained is stored under it with its key.',
        accounts: 'ACME accounts',
        noAccount: 'No account: create one for the chosen ACME authority.',
        newAccount: 'New account',
        removeAccount: 'Remove this account',
        confirmRemove: 'Remove account “{name}” from Sulfur? It stays registered with the ACME server.',
        account: 'Account',
        request: 'Request a certificate',
        dns: 'DNS names',
        ips: 'IP addresses',
        challenge: 'Challenge',
        challenges: {
          'http-01': 'HTTP-01 (Sulfur answers on the HTTP port)',
          'dns-01': 'DNS-01 (TXT record to create)'
        },
        http01Port: 'HTTP-01 port',
        http01Hint:
          'The ACME server requests http://<name>/.well-known/acme-challenge/…: port {port} of this PC must be reachable from it (port 80 for a public authority).',
        submit: 'Request',
        cancel: 'Cancel',
        continueDns: 'Records created: continue',
        dnsRecords: 'Create these TXT records, wait for them to propagate, then continue:',
        recordName: 'Name',
        recordValue: 'Value',
        result: 'Certificate obtained (no. {serial}) and stored under its issuing authority.',
        showResult: 'Show',
        cancelled: 'Order cancelled',
        renew: 'Renew (ACME)',
        revokeAcme: 'Revoke with the ACME authority',
        confirmRevoke: 'Revoke “{name}” with the ACME authority? This cannot be undone.',
        steps: {
          order: 'Order: {names}',
          http01: 'HTTP-01 challenges served on port {port}',
          dns01: '{count} TXT record(s) to create',
          validating: 'The authority is validating the challenges…',
          finalize: 'Generating the key ({algorithm}) and finalizing',
          download: 'Downloading the certificate',
          done: 'Certificate obtained (no. {serial})'
        },
        form: {
          title: 'New ACME account',
          name: 'Account name',
          directory: 'ACME authority',
          presets: {
            letsencrypt: 'Let’s Encrypt',
            letsencryptStaging: 'Let’s Encrypt (staging)',
            sulfur: 'Sulfur ACME server (running)',
            custom: 'Other (directory URL)'
          },
          directoryUrl: 'Directory URL',
          email: 'Contact email address',
          agree: 'I accept the terms of service of the ACME authority',
          eab: 'External account binding (EAB), if the authority requires it',
          eabKid: 'Key identifier (kid)',
          eabHmacKey: 'HMAC key (base64url)',
          trust: 'ACME server certificate',
          trustSystem: 'Checked against the system authorities',
          trustAuthority: 'Checked against the Sulfur authority “{name}”',
          trustInsecure: 'Not checked (tests only)',
          submit: 'Create the account'
        }
      },
      server: {
        hint: 'Sulfur authorities issue certificates over ACME: Certbot, acme.sh, cert-manager or a compatible device get and renew their certificates automatically.',
        authority: 'Signing authority',
        host: 'Listening address',
        port: 'Port',
        tls: 'HTTPS (certificate signed by the chosen authority)',
        recommendedKeys: 'Recommended keys only (Post-Quantum or Classical: refuse P-256 and RSA 2048)',
        weakKey:
          'Key refused: only recommended keys are accepted (ML-DSA-87, ECDSA P-384 or P-521, RSA 3072 or more). With Certbot: --key-type ecdsa --elliptic-curve secp384r1.',
        validation: 'Request validation',
        validationModes: {
          challenges: 'HTTP-01 / DNS-01 challenges checked',
          auto: 'Automatic, no challenge (tests)'
        },
        http01Port: 'Port requested for HTTP-01',
        validityDays: 'Certificate validity (days)',
        profile: 'Certificate profile',
        start: 'Start',
        stop: 'Stop',
        running: 'Running: {url}',
        stoppedState: 'Stopped',
        directory: 'Directory',
        accounts: '{count} account(s)',
        certbot: 'Example with Certbot:',
        certbotHint:
          'Certbot must trust the authority: export its chain (Export → Certificate and chain) and point REQUESTS_CA_BUNDLE to it.',
        log: 'Log',
        clearLog: 'Clear',
        noLog: 'No request yet.',
        started: 'ACME server started: {url}',
        stopped: 'ACME server stopped',
        accountCreated: 'Account created: {id} ({contact})',
        orderCreated: 'Order {id}: {names} ({mode})',
        modes: { challenges: 'challenges checked', auto: 'automatic validation' },
        http01Status: 'HTTP response {status}',
        http01Mismatch: 'wrong HTTP-01 response',
        dns01Missing: 'TXT record missing or wrong',
        challengeValid: '{type} challenge passed for {name}',
        challengeInvalid: '{type} challenge failed for {name}: {error}',
        issued: 'Certificate {serial} issued: {names}',
        revoked: 'Certificate {serial} revoked ({reason})'
      }
    },
    errors: {
      unknownKeyAlgorithm: 'Unknown key algorithm: {name}',
      keyEncrypted: 'The private key is encrypted: enter its password',
      invalidKey: 'Unreadable private key ({message})',
      unsupportedKey: 'Unsupported key type: {type}',
      missingCommonName: 'Enter the common name (CN)',
      invalidCountry: 'Country: two letters (ISO 3166 code, e.g. FR)',
      invalidEmail: 'Invalid email address (ASCII characters, name@domain form)',
      fieldTooLong: '{field} field too long: {max} characters at most',
      invalidDns: 'Invalid DNS name: {value}',
      invalidIp: 'Invalid IP address: {value}',
      invalidUri: 'Invalid URI: {value}',
      roleTooLong: 'Role too long (127 bytes maximum)',
      invalidValidity: 'Validity: whole number of days from 1 to {max}',
      unknownProfile: 'Unknown profile: {profile}',
      opcuaNeedsUri: 'An OPC UA application certificate needs its application URI (e.g. urn:hostname:Application)',
      invalidCsr: 'Unreadable certificate signing request ({message})',
      csrSignature: 'The signature of the request is invalid',
      unknownAuthority: 'Unknown authority',
      parentCannotSign: 'This authority cannot sign another authority (path length 0)',
      invalidCertificate: 'Unreadable certificate ({message})',
      notAuthority: 'This certificate is not an authority certificate (basic constraints CA missing)',
      keyMismatch: 'The private key does not match the certificate',
      alreadyImported: 'This authority is already present',
      certificateAlreadyImported: 'This certificate is already present',
      issuerUnknown:
        'The issuing authority of this certificate ({issuer}) is missing: import it first, or append it to the certificate (chain)',
      noAuthorityKey:
        'This authority was imported without its private key: it cannot sign. Import it again with its key.',
      acme: {
        noChain: 'The ACME server did not provide the chain of the issuing authority',
        chooseAuthority: 'Choose the authority that signs the certificates',
        invalidPort: 'Invalid port (1 to 65535)',
        invalidValidity: 'Invalid validity (1 to 3650 days)',
        portInUse: 'Port {port} is already in use',
        portDenied: 'Access to port {port} denied',
        timeout: 'No response from {url}',
        untrusted:
          'ACME server certificate not recognized ({url}): choose the trusted authority of the account. {message}',
        unreachable: 'ACME server unreachable ({url}): {message}',
        badDirectory: 'Invalid ACME directory: {url}',
        noNonce: 'The ACME server did not provide a replay nonce',
        badNonce: 'Replay nonce refused by the ACME server',
        unknownAccount: 'Unknown ACME account',
        invalidDirectory: 'Invalid directory URL (http:// or https://)',
        mustAgree: 'Accept the terms of service of the ACME authority ({url})',
        eabRequired: 'This authority requires an external account binding (EAB): enter its key identifier and HMAC key',
        noLocation: 'Incomplete response from the ACME server (resource location missing)',
        busy: 'An ACME order is already running',
        noIdentifier: 'Enter at least one DNS name or IP address',
        dnsForIp: 'The DNS-01 challenge does not apply to IP addresses: choose HTTP-01',
        wildcardNeedsDns: 'A wildcard name (*.) requires the DNS-01 challenge',
        notWaiting: 'No order is waiting for DNS records',
        noChallenge: 'The authority does not offer the {type} challenge for {name}',
        challengeFailed: 'Challenge failed for {name}: {detail}',
        orderState: 'Order in state “{status}”',
        pollTimeout: 'The ACME authority did not answer in time',
        http01Port: 'Cannot listen on HTTP-01 port {port} ({message})',
        notAcme: 'This certificate was not obtained over ACME'
      },
      p12: {
        invalid: 'Unreadable or damaged PKCS#12 file',
        wrongPassword: 'Wrong PKCS#12 file password',
        unsupported: 'Unsupported PKCS#12 algorithm: {algorithm}',
        enveloped: 'PKCS#12 file encrypted for a recipient (public key): not supported',
        empty: 'The PKCS#12 file holds no certificate'
      },
      hasChildren: 'Delete its {count} intermediate authority(ies) first',
      unknownCertificate: 'Unknown certificate',
      unknownReason: 'Unknown revocation reason: {reason}',
      alreadyRevoked: 'Certificate already revoked',
      revokedKept: 'A revoked certificate stays in the revocation list',
      noPrivateKey: 'The private key of this certificate is not known (signed request)',
      unknownFormat: 'Unknown export format: {format}',
      pemExpected: 'Expected a PEM file'
    }
  }
}

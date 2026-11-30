# Engie France

Retrouvez votre compte client **Engie** (particuliers, France) dans Gladys : contrats d'électricité et de gaz, consommation de chaque journée, prix du kWh, factures et solde à payer. L'intégration fournit aussi les **modèles de contrat** des offres Engie Elec Référence (Base et Heures creuses) et Elec Car (super heures creuses), pour que Gladys calcule le coût de votre consommation.

> Intégration non officielle : Engie ne publie pas d'API. Elle utilise le même service que l'application mobile Engie, comme l'intégration Home Assistant dont elle s'inspire. Engie peut le modifier à tout moment.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Engie France** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

1. Ouvrez l'onglet **Configuration** de l'intégration.
2. Saisissez l'**e-mail** et le **mot de passe** de votre espace client Engie (ceux de l'application Engie), puis enregistrez.
3. Cliquez sur **Se connecter**.
   - Si Engie demande un code de vérification, il vous l'envoie (SMS ou e-mail) ; avec une application d'authentification, ouvrez-la. Saisissez le code dans **Valider le code**.
   - Le code n'est demandé qu'une fois : la session est gardée dans le volume `/data` de l'intégration et renouvelée automatiquement.
4. Ouvrez l'onglet **Découverte** et ajoutez les appareils.

L'**intervalle de rafraîchissement** (6 heures par défaut, de 1 à 24) règle la fréquence de lecture du compte. Engie publie la consommation d'une journée le lendemain : quelques lectures par jour suffisent.

Autres boutons de la page Configuration :

- **Rafraîchir maintenant** : lit le compte tout de suite ;
- **Afficher mes prix** : les prix du kWh et l'abonnement connus d'Engie, et le modèle de contrat à choisir dans Gladys ;
- **Se déconnecter** : oublie la session enregistrée.

## Appareils

| Appareil                                     | Valeurs                                                                                                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Engie – Compte …** (un par compte contrat) | Solde à payer, montant et date de la dernière facture, date de la prochaine facture                                           |
| **Engie – Électricité (…)** (un par contrat) | Consommation journalière (kWh), coût de la journée calculé par Engie, prix du kWh TTC, abonnement mensuel TTC, nom de l'offre |
| **Engie – Gaz (…)** (un par contrat)         | Consommation de gaz journalière (kWh), coût de la journée, prix du kWh TTC, abonnement mensuel TTC, nom de l'offre            |

Les journées sont publiées datées dès que l'appareil est ajouté, avec l'historique des 35 derniers jours. La journée en cours n'est jamais publiée : Engie la complète le lendemain.

## Contrats d'énergie : les modèles Engie

Dans Gladys, ouvrez **Énergie → Contrats**, créez un contrat sur l'appareil **Engie – Électricité** (ou sur votre compteur Linky s'il est déjà dans Gladys), puis choisissez l'un des modèles de l'intégration :

| Modèle                                    | Prix à saisir                                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Engie Elec Référence – Base**           | prix du kWh, abonnement mensuel                                                                                                                    |
| **Engie Elec Référence – Heures creuses** | prix heures pleines et heures creuses, plages d'heures creuses, abonnement                                                                         |
| **Engie Elec Car – Super heures creuses** | prix heures pleines, heures creuses et super heures creuses, plages d'heures creuses et de super heures creuses (2 h – 6 h par défaut), abonnement |

Les prix dépendent de votre offre et de votre puissance : le bouton **Afficher mes prix** donne ceux qu'Engie connaît, sinon reportez ceux de votre facture.

Avec une consommation journalière, Gladys ne connaît pas la répartition heures pleines / heures creuses d'une journée : pour un calcul exact des offres Heures creuses et Elec Car, attachez le contrat à un compteur qui fournit la courbe de charge à la demi-heure (intégration Enedis ou Téléinfo, par exemple).

**Gaz** : les contrats d'énergie de Gladys ne calculent encore que l'électricité. Il n'y a donc pas de modèle gaz ; le coût de chaque journée de gaz est celui calculé par Engie, publié sur l'appareil Gaz.

## Scènes et tableaux de bord

### Déclencheurs

| Déclencheur                          | Quand                                                            | Variables                                                |
| ------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------- |
| **Nouvelle facture Engie**           | Engie a émis une nouvelle facture (filtre : compte)              | montant, date, date d'échéance, numéro, numéro de compte |
| **Nouvelle journée de consommation** | Engie a publié une nouvelle journée (filtres : contrat, énergie) | énergie, jour, consommation (kWh), coût (€)              |
| **Solde à payer modifié**            | Le solde du compte a changé (filtre : compte)                    | nouveau solde, solde précédent, numéro de compte         |
| **Session Engie expirée**            | Engie a fermé la session : reconnectez-vous                      | raison                                                   |

À l'installation, la première lecture enregistre seulement la situation du compte : les factures déjà émises ne sont pas « nouvelles ». Un redémarrage ne déclenche jamais deux fois le même événement.

### Actions

- **Rafraîchir les données Engie** : lit le compte et renvoie le solde, le montant et la date de la dernière facture, et le nombre de contrats. Elle ne déclenche aucun déclencheur, pour qu'une scène ne puisse pas tourner en boucle : la lecture programmée suivante s'en charge.
- **Lire la dernière journée de consommation** (électricité ou gaz) : renvoie le jour, la consommation, le coût et le prix du kWh.

### Widget

Le widget **Compte Engie** affiche la dernière journée d'électricité et de gaz, le solde à payer, deux semaines de consommation en graphique, la dernière et la prochaine facture, le prix du kWh et l'état de la connexion, avec un bouton **Rafraîchir**.

## Confidentialité

Le mot de passe n'est envoyé qu'à Engie. Les jetons de session sont gardés dans le volume `/data` de l'intégration (fichier lisible par elle seule) et n'apparaissent jamais dans les logs.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-engie-france/issues).

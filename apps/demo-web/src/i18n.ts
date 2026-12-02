import { LOCALES, RTL_LOCALES, type Locale } from '@kine/shared';

/**
 * UI chrome strings — labels, headings, button text.
 *
 * Deliberately separate from packages/shared/src/cues.ts. The cue catalogue is
 * clinically-reviewed spoken/written guidance said TO a patient during an
 * exercise; it has a review workflow because a wrong sentence there is a
 * safety issue. This file is interface chrome ("Continuer", "Nom") — normal
 * product copy, no clinical review needed. Keeping them apart means the cue
 * catalogue's review process never gets diluted by menu labels.
 *
 * EVERY visible string in the app must come from here (or from the cue
 * catalogue). A hardcoded literal in a template — even one line — means an
 * English or Arabic speaker hits French mid-flow the moment they reach that
 * screen, which is worse than not translating at all: it looks broken rather
 * than unfinished.
 */

type Key =
  | 'lang.prompt'
  | 'lang.fr'
  | 'lang.ar'
  | 'lang.en'
  | 'profile.eyebrow'
  | 'profile.title'
  | 'profile.lead'
  | 'profile.name'
  | 'profile.namePlaceholder'
  | 'profile.age'
  | 'profile.area'
  | 'profile.prescriber'
  | 'profile.continue'
  | 'profile.back'
  | 'area.knee'
  | 'area.hip'
  | 'area.ankle'
  | 'area.back'
  | 'area.shoulder'
  | 'area.other'
  | 'prescriber.physio'
  | 'prescriber.doctor'
  | 'prescriber.center'
  | 'prescriber.other'
  | 'home.greeting'
  | 'home.ready'
  | 'home.sessionInfo'
  | 'home.start'
  | 'home.videoConsent'
  | 'home.videoConsentHint'
  | 'home.advanced'
  | 'home.editProfile'
  | 'home.setupHint'
  | 'banner.prototype'
  | 'session.finish'
  | 'app.name'
  | 'app.tag'
  | 'profile.optional'
  | 'areaHint.shoulder'
  | 'areaHint.knee'
  | 'areaHint.hip'
  | 'areaHint.ankle'
  | 'areaHint.back'
  | 'areaHint.other'
  | 'position.seated'
  | 'position.standing'
  | 'position.lying'
  | 'status.showUpperBody'
  | 'home.setupHintSeated'
  | 'home.programTitle'
  | 'home.repsEach'
  | 'home.language'
  | 'session.exerciseOf'
  | 'session.skip'
  | 'between.eyebrow'
  | 'between.countdown'
  | 'between.go'
  | 'done.perExercise'
  | 'done.repsShort'
  | 'done.notDone'
  | 'done.titleNone'
  | 'advanced.eyebrow'
  | 'advanced.title'
  | 'advanced.lead'
  | 'advanced.exercise'
  | 'advanced.reps'
  | 'advanced.start'
  | 'advanced.calibrate'
  | 'advanced.back'
  | 'status.preparing'
  | 'status.stepBack'
  | 'status.holdStill'
  | 'status.ready'
  | 'status.calibrateReady'
  | 'status.lost'
  | 'status.cameraError'
  | 'error.cameraDenied'
  | 'error.cameraNotFound'
  | 'error.insecureContext'
  | 'record.start'
  | 'record.stop'
  | 'record.notePrompt'
  | 'debug.label'
  | 'done.eyebrow'
  | 'done.title'
  | 'done.reps'
  | 'done.quality'
  | 'done.duration'
  | 'done.romLabel'
  | 'done.romDisclaimer'
  | 'done.cuesTitle'
  | 'done.again'
  | 'replay.title'
  | 'replay.hint'
  | 'replay.play'
  | 'replay.pause'
  | 'consent.eyebrow'
  | 'consent.title'
  | 'consent.lead'
  | 'consent.whatTitle'
  | 'consent.what'
  | 'consent.whoTitle'
  | 'consent.who'
  | 'consent.whereTitle'
  | 'consent.where'
  | 'consent.choiceTitle'
  | 'consent.choice'
  | 'consent.read'
  | 'consent.accept'
  | 'consent.refuse'
  | 'consent.refuseConfirm'
  | 'consent.refused'
  | 'home.privacy'
  | 'home.withdraw'
  | 'home.withdrawConfirm'
  | 'home.withdrawn'
  | 'home.signoutConfirm'
  | 'history.reviewed'
  | 'home.followedBy'
  | 'home.noProgram'
  | 'home.waiting'
  | 'home.doneTodayNext'
  | 'home.doneToday'
  | 'home.doneTitle'
  | 'home.restDayNext'
  | 'home.restDay'
  | 'home.restTitle'
  | 'home.signout'
  | 'feedback.from'
  | 'feedback.yourPhysio'
  | 'feedback.about'
  | 'feedback.status.good'
  | 'feedback.status.watch'
  | 'feedback.status.adjust'
  | 'done.sending'
  | 'done.sendingVideo'
  | 'done.sent'
  | 'done.queued'
  | 'done.sendFailed'
  | 'welcome.eyebrow'
  | 'welcome.title'
  | 'welcome.lead'
  | 'welcome.qrTitle'
  | 'welcome.qrText'
  | 'welcome.codeTitle'
  | 'welcome.codeGo'
  | 'welcome.emailTitle'
  | 'welcome.emailPh'
  | 'welcome.passwordPh'
  | 'welcome.emailGo'
  | 'welcome.pro'
  | 'welcome.demo'
  | 'welcome.codeShort'
  | 'welcome.emailMissing'
  | 'welcome.tooMany'
  | 'welcome.badCode'
  | 'welcome.badLink'
  | 'welcome.badEmail'
  | 'error.generic'
  | 'error.offline'
  | 'session.set'
  | 'nav.history'
  | 'history.back'
  | 'history.title'
  | 'history.lead'
  | 'history.emptyTitle'
  | 'history.emptyLead'
  | 'history.reps'
  | 'history.exercises'
  | 'history.video'
  | 'history.sessionOne'
  | 'history.sessionMany'
  | 'history.thisWeek'
  | 'history.trendTitle'
  | 'history.trendUp'
  | 'history.trendDown'
  | 'history.trendFlat'
  | 'history.trendHint'
  | 'home.lastSession'
  | 'home.weekOne'
  | 'home.weekMany'
  | 'done.saving'
  | 'done.saved'
  | 'done.saveFailed'
  | 'done.stored'
  | 'done.delete'
  | 'done.deleteConfirm'
  | 'done.deleted'
  | 'replay.position'
  | 'replay.speed'
  | 'setup.shoulders'
  | 'setup.elbows'
  | 'setup.wrists'
  | 'setup.hips'
  | 'setup.knees'
  | 'setup.ankles'
  | 'share.title'
  | 'share.lead'
  | 'share.image'
  | 'share.imageMeta'
  | 'share.clip'
  | 'share.clipMeta'
  | 'share.clipPreparing'
  | 'share.camera'
  | 'share.cameraMeta'
  | 'share.text'
  | 'share.textMeta'
  | 'share.close'
  | 'share.downloaded'
  | 'share.sent'
  | 'clip.bestRep'
  | 'img.skeletonOnly'
  | 'img.smallPrint'
  | 'voice.missing'
  | 'home.trustPrivate'
  | 'home.trustVoice'
  | 'home.trustPhysio'
  | 'done.exercisesDone'
  | 'done.leftArm'
  | 'done.rightArm'
  | 'done.romChart'
  | 'done.qualityChart'
  | 'done.goal'
  | 'done.share'
  | 'done.shareCopied'
  | 'done.shareHeading'
  | 'done.noCues'
  | 'done.tooFast'
  | 'done.correctionsHint'
  | 'done.tracking'
  | 'video.title'
  | 'video.hint'
  | 'video.share'
  | 'video.download'
  | 'cal.eyebrow'
  | 'cal.title'
  | 'cal.restAngle'
  | 'cal.peakAngle'
  | 'cal.movements'
  | 'cal.impossible'
  | 'cal.verdictOk'
  | 'cal.verdictBad'
  | 'cal.warningsTitle'
  | 'cal.definitionLabel'
  | 'cal.copy'
  | 'cal.copied'
  | 'cal.copyDenied'
  | 'cal.download'
  | 'cal.back'
  | 'nav.back';

type Dict = Record<Key, string>;

const STRINGS: Record<Locale, Dict> = {
  fr: {
    'lang.prompt': 'Choisissez votre langue',
    'lang.fr': 'Français',
    'lang.ar': 'العربية',
    'lang.en': 'English',

    'profile.eyebrow': 'Avant de commencer',
    'profile.title': "Bienvenue",
    'profile.lead': "Indiquez votre prénom pour commencer.",
    'profile.name': 'Votre prénom',
    'profile.namePlaceholder': 'Ex. Fatima',
    'profile.age': 'Âge',
    'profile.area': 'Zone de rééducation',
    'profile.prescriber': 'Qui a prescrit ce programme ?',
    'profile.continue': 'Continuer',
    'profile.back': 'Retour',
    'area.knee': 'Genou',
    'area.hip': 'Hanche',
    'area.ankle': 'Cheville',
    'area.back': 'Dos',
    'area.shoulder': "Épaule et bras",
    'area.other': 'Autre',
    'prescriber.physio': 'Kinésithérapeute',
    'prescriber.doctor': 'Médecin',
    'prescriber.center': 'Centre de rééducation',
    'prescriber.other': 'Autre',

    'home.greeting': 'Bonjour {name}',
    'home.ready': 'Votre séance est prête',
    'home.sessionInfo': '{count} exercices · environ {minutes} min',
    'home.start': 'Commencer la séance',
    'home.videoConsent': 'Enregistrer une vidéo pour mon kiné',
    'home.videoConsentHint':
      'Optionnel. Sans cette option, seul le squelette (aucune image de vous) est conservé.',
    'home.advanced': 'Options avancées',
    'home.editProfile': 'Modifier le profil',
    'home.setupHint':
      'Posez le téléphone debout, à environ 2 mètres. Tout votre corps doit être visible à l’écran.',
    'banner.prototype': 'Prototype — définitions non validées cliniquement',
    'done.titleNone': 'Séance arrêtée.',
    'session.finish': 'Terminer',
    'app.name': "Kiné à domicile",
    'app.tag': "Prototype",
    'profile.optional': "(facultatif)",
    'areaHint.shoulder': "Exercices assis",
    'areaHint.knee': "Assis, debout, allongé",
    'areaHint.hip': "Debout et allongé",
    'areaHint.ankle': "Assis et debout",
    'areaHint.back': "Principalement assis",
    'areaHint.other': "Exercices assis",
    'position.seated': "Assis",
    'position.standing': "Debout",
    'position.lying': "Allongé",
    'status.showUpperBody': "Asseyez-vous face au téléphone, le haut du corps visible",
    'home.setupHintSeated': "Posez le téléphone debout sur une table, à 1,5 – 2 mètres, et asseyez-vous face à lui. Vos bras et le haut de votre corps doivent être visibles. Un bras ou les deux : les deux comptent.",
    'home.programTitle': "Programme du jour",
    'home.repsEach': "{reps} répétitions",
    'home.language': "Langue",
    'session.exerciseOf': "Exercice {n}/{total}",
    'session.skip': "Suivant",
    'between.eyebrow': "Bien joué — exercice suivant",
    'between.countdown': "Reprise automatique dans {s} s",
    'between.go': "Je suis prêt",
    'done.perExercise': "Détail par exercice",
    'done.repsShort': "rép.",
    'done.notDone': "non réalisé",

    'advanced.eyebrow': 'Options avancées',
    'advanced.title': 'Choisir un exercice',
    'advanced.lead': 'Posez le téléphone sur une table, à environ deux mètres.',
    'advanced.exercise': 'Exercice',
    'advanced.reps': 'Répétitions',
    'advanced.start': 'Commencer',
    'advanced.calibrate': 'Calibrer cet exercice',
    'advanced.back': 'Retour',

    'status.preparing': 'Préparation…',
    'status.stepBack': 'Reculez, je dois voir tout votre corps',
    'status.holdStill': 'Ne bougez pas…',
    'status.ready': 'Prêt',
    'status.calibrateReady': 'Faites 5 à 8 répétitions à votre rythme',
    'status.lost': 'Je ne vous vois plus',
    'status.cameraError': 'Erreur caméra : {message}',

    'error.cameraDenied':
      'Accès à la caméra refusé. Autorisez la caméra dans les réglages du navigateur.',
    'error.cameraNotFound': 'Aucune caméra détectée sur cet appareil.',
    'error.insecureContext': 'La caméra exige HTTPS. Ouvrez la page en https ou sur localhost.',

    'record.start': 'Enregistrer',
    'record.stop': 'Arrêter',
    'record.notePrompt': 'Note pour cet enregistrement ?',
    'debug.label': 'Détails',

    'done.eyebrow': 'Séance terminée',
    'done.title': 'Belle séance.',
    'done.reps': 'répétitions',
    'done.quality': 'qualité',
    'done.duration': 'durée',
    'done.romLabel': 'Amplitude estimée',
    'done.romDisclaimer': 'Valeur indicative issue de la caméra — ce n’est pas une mesure clinique.',
    'done.cuesTitle': 'Rappels donnés',
    'done.again': 'Nouvelle séance',

    'replay.title': 'Revoir la séance',
    'replay.hint': 'Squelette enregistré — aucune image de vous n’est stockée.',
    'replay.play': 'Lecture',
    'replay.pause': 'Pause',
    'consent.eyebrow': "Avant de commencer",
    'consent.title': "Vos données, en clair",
    'consent.lead': "{center} vous suit avec cette application. Voici ce qui se passe avec vos séances.",
    'consent.whatTitle': "Ce qui est envoyé",
    'consent.what': "Le mouvement de votre squelette (des points, aucune image de vous), le nombre de répétitions et leur qualité. La vidéo de la caméra seulement si vous cochez la case avant une séance.",
    'consent.whoTitle': "Qui le voit",
    'consent.who': "Votre kinésithérapeute et l’équipe de {center}. Personne d’autre.",
    'consent.whereTitle': "Où et combien de temps",
    'consent.where': "Sur des serveurs en Europe, tant que votre centre suit votre rééducation. Votre kiné peut tout vous remettre ou tout effacer à votre demande.",
    'consent.choiceTitle': "Votre choix",
    'consent.choice': "Vous pouvez retirer votre accord à tout moment, depuis l’accueil de l’application.",
    'consent.read': "Lire la politique de confidentialité complète",
    'consent.accept': "J’accepte",
    'consent.refuse': "Je refuse",
    'consent.refuseConfirm': "Sans votre accord, vos séances ne peuvent pas être envoyées à votre kiné et vous serez déconnecté. Continuer ?",
    'consent.refused': "Vous avez refusé : rien n’a été envoyé. Parlez-en avec votre kiné si vous changez d’avis.",
    'home.privacy': "Confidentialité",
    'home.withdraw': "Retirer mon accord",
    'home.withdrawConfirm': "Retirer votre accord ? Plus rien ne sera envoyé et vous serez déconnecté. Pour effacer ce qui a déjà été envoyé, demandez-le à votre kiné.",
    'home.withdrawn': "Accord retiré. Vous êtes déconnecté.",
    'home.signoutConfirm': "Se déconnecter de ce téléphone ? Vous aurez besoin de votre code, lien ou mot de passe pour revenir.",
    'history.reviewed': "Évaluée par votre kiné",
    'home.followedBy': "Suivi par {center}",
    'home.noProgram': "Votre kinésithérapeute n’a pas encore préparé votre programme. Il apparaîtra ici.",
    'home.waiting': "Programme en préparation",
    'home.doneTodayNext': "Bravo, c’est fait pour aujourd’hui. Prochaine séance : {date}.",
    'home.doneToday': "Bravo, c’est fait pour aujourd’hui.",
    'home.doneTitle': "Séance du jour faite",
    'home.restDayNext': "Pas de séance prévue aujourd’hui. Prochaine : {date}. Vous pouvez quand même en faire une.",
    'home.restDay': "Pas de séance prévue aujourd’hui.",
    'home.restTitle': "Jour de repos",
    'home.signout': "Se déconnecter",
    'feedback.from': "{name} a évalué votre séance",
    'feedback.yourPhysio': "Votre kiné",
    'feedback.about': "Séance {date}",
    'feedback.status.good': "Très bonne séance, continuez ainsi.",
    'feedback.status.watch': "Bonne séance — quelques points à surveiller.",
    'feedback.status.adjust': "Votre programme va être ajusté.",
    'done.sending': "Envoi à {center}…",
    'done.sendingVideo': "Envoi de la vidéo… {p} %",
    'done.sent': "Envoyée à {center} ✓",
    'done.queued': "Enregistrée — sera envoyée à votre kiné dès que la connexion revient",
    'done.sendFailed': "Enregistrée sur ce téléphone, l’envoi a échoué",
    'welcome.eyebrow': "Rééducation à domicile",
    'welcome.title': "Bienvenue",
    'welcome.lead': "Votre kinésithérapeute vous a donné un accès. Choisissez celui que vous avez.",
    'welcome.qrTitle': "J’ai un QR code ou un lien",
    'welcome.qrText': "Scannez le QR code avec l’appareil photo du téléphone, ou ouvrez le lien reçu. L’application s’ouvre directement sur votre programme.",
    'welcome.codeTitle': "J’ai un code à 6 chiffres",
    'welcome.codeGo': "Valider le code",
    'welcome.emailTitle': "J’ai un email et un mot de passe",
    'welcome.emailPh': "Adresse email",
    'welcome.passwordPh': "Mot de passe",
    'welcome.emailGo': "Se connecter",
    'welcome.pro': "Je suis kinésithérapeute → Espace pro",
    'welcome.demo': "Essayer sans compte (démo)",
    'welcome.codeShort': "Le code a 6 chiffres.",
    'welcome.emailMissing': "Saisissez votre email et votre mot de passe.",
    'welcome.tooMany': "Trop d’essais. Réessayez dans 15 minutes.",
    'welcome.badCode': "Ce code n’est pas valide ou a expiré. Demandez-en un nouveau à votre kiné.",
    'welcome.badLink': "Ce lien n’est plus valide. Demandez-en un nouveau à votre kiné.",
    'welcome.badEmail': "Email ou mot de passe incorrect.",
    'error.generic': "Une erreur est survenue. Réessayez.",
    'error.offline': "Pas de connexion internet.",
    'session.set': "série {n}/{of}",
    'nav.history': "Mes séances",
    'history.back': "← Mes séances",
    'history.title': "Mes séances",
    'history.lead': "Vos séances, enregistrées sur ce téléphone.",
    'history.emptyTitle': "Aucune séance pour l’instant",
    'history.emptyLead': "Chaque séance terminée est enregistrée ici, avec vos progrès au fil des jours.",
    'history.reps': "{n} répétitions",
    'history.exercises': "{done}/{total} exercices",
    'history.video': "vidéo",
    'history.sessionOne': "séance",
    'history.sessionMany': "séances",
    'history.thisWeek': "cette semaine",
    'history.trendTitle': "Qualité du mouvement",
    'history.trendUp': "+{n} pts depuis le début",
    'history.trendDown': "−{n} pts depuis le début",
    'history.trendFlat': "Stable",
    'history.trendHint': "Votre courbe de progrès apparaîtra dès la deuxième séance.",
    'home.lastSession': "Dernière séance · {when}",
    'home.weekOne': "{n} séance cette semaine",
    'home.weekMany': "{n} séances cette semaine",
    'done.saving': "Enregistrement…",
    'done.saved': "Séance enregistrée sur ce téléphone",
    'done.saveFailed': "Impossible d’enregistrer (navigation privée ?)",
    'done.stored': "Enregistrée le {date}",
    'done.delete': "Supprimer cette séance",
    'done.deleteConfirm': "Supprimer définitivement cette séance de ce téléphone ?",
    'done.deleted': "Séance supprimée",
    'replay.position': "Position dans la vidéo",
    'replay.speed': "Vitesse de lecture",
    'setup.shoulders': "Épaules",
    'setup.elbows': "Coudes",
    'setup.wrists': "Mains",
    'setup.hips': "Hanches",
    'setup.knees': "Genoux",
    'setup.ankles': "Chevilles",
    'share.title': "Partager avec mon kiné",
    'share.lead': "Vous choisissez quoi envoyer, et à qui. Rien n’est envoyé automatiquement.",
    'share.image': "Résumé en image",
    'share.imageMeta': "Une page claire, prête pour WhatsApp",
    'share.clip': "Résumé + vidéo du squelette",
    'share.clipMeta': "Votre meilleure répétition, sans aucune image de vous",
    'share.clipPreparing': "Préparation de la vidéo… {p} %",
    'share.camera': "Vidéo de la caméra",
    'share.cameraMeta': "Enregistrée avec votre accord",
    'share.text': "Texte seulement",
    'share.textMeta': "Les chiffres clés, en quelques lignes",
    'share.close': "Fermer",
    'share.downloaded': "Fichiers téléchargés — joignez-les à un message pour votre kiné.",
    'share.sent': "Partagé",
    'clip.bestRep': "Meilleure répétition",
    'img.skeletonOnly': "Squelette uniquement — aucune image du patient",
    'img.smallPrint': "Valeurs indicatives issues de la caméra. Exercices en brouillon, seuils à valider par un kinésithérapeute.",
    'voice.missing': "Pas de voix installée pour cette langue sur ce téléphone : les consignes s’affichent à l’écran.",
    'home.trustPrivate': 'Aucune vidéo sans votre accord',
    'home.trustVoice': 'Guidage vocal à chaque mouvement',
    'home.trustPhysio': 'Résultats prêts pour votre kiné',
    'done.exercisesDone': 'exercices',
    'done.leftArm': 'Bras gauche',
    'done.rightArm': 'Bras droit',
    'done.romChart': 'Amplitude à chaque répétition',
    'done.qualityChart': 'Qualité de chaque répétition',
    'done.goal': 'objectif',
    'done.share': 'Partager avec mon kiné',
    'done.shareCopied': 'Résumé copié — collez-le dans un message à votre kiné.',
    'done.shareHeading': 'Résumé de séance — Kiné à domicile',
    'done.noCues': 'Aucune correction nécessaire : mouvements bien contrôlés.',
    'done.tooFast': 'Mouvements trop rapides (non comptés)',
    'done.correctionsHint': 'Ces rappels aident votre kiné à ajuster le programme.',
    'done.tracking': 'suivi caméra',

    'video.title': 'Vidéo de la séance',
    'video.hint': 'Enregistrée avec votre accord, pour votre kinésithérapeute.',
    'video.share': 'Partager avec mon kiné',
    'video.download': 'Télécharger',

    'cal.eyebrow': 'Calibration',
    'cal.title': 'Ajusté à vous.',
    'cal.restAngle': 'angle au repos',
    'cal.peakAngle': 'angle max',
    'cal.movements': 'mouvements',
    'cal.impossible': 'Calibration impossible.',
    'cal.verdictOk':
      'Vérifié : avec ces valeurs, le moteur compte {reps} répétitions, soit exactement ce que contient l’enregistrement.',
    'cal.verdictBad':
      'À revoir : le moteur compte {reps} répétitions alors que l’enregistrement en contient {expected}. Recommencez l’enregistrement avant d’utiliser ces valeurs.',
    'cal.warningsTitle': 'Remarques',
    'cal.definitionLabel': 'Définition calibrée',
    'cal.copy': 'Copier',
    'cal.copied': 'Copié',
    'cal.copyDenied': 'Copie refusée par le navigateur. Utilisez « Télécharger ».',
    'cal.download': 'Télécharger',
    'cal.back': 'Retour',

    'nav.back': '← Retour',
  },

  ar: {
    'lang.prompt': 'اختر لغتك',
    'lang.fr': 'Français',
    'lang.ar': 'العربية',
    'lang.en': 'English',

    'profile.eyebrow': 'قبل البدء',
    'profile.title': "مرحباً بك",
    'profile.lead': "اكتب اسمك الأول للبدء.",
    'profile.name': 'اسمك',
    'profile.namePlaceholder': 'مثال: فاطمة',
    'profile.age': 'العمر',
    'profile.area': 'منطقة إعادة التأهيل',
    'profile.prescriber': 'من وصف هذا البرنامج؟',
    'profile.continue': 'متابعة',
    'profile.back': 'رجوع',
    'area.knee': 'الركبة',
    'area.hip': 'الورك',
    'area.ankle': 'الكاحل',
    'area.back': 'الظهر',
    'area.shoulder': "الكتف والذراع",
    'area.other': 'أخرى',
    'prescriber.physio': 'أخصائي علاج طبيعي',
    'prescriber.doctor': 'طبيب',
    'prescriber.center': 'مركز إعادة تأهيل',
    'prescriber.other': 'أخرى',

    'home.greeting': 'مرحباً {name}',
    'home.ready': 'جلستك جاهزة',
    'home.sessionInfo': '{count} تمارين · حوالي {minutes} دقيقة',
    'home.start': 'ابدأ الجلسة',
    'home.videoConsent': 'تسجيل فيديو لأخصائي العلاج الطبيعي',
    'home.videoConsentHint': 'اختياري. بدون هذا الخيار، يُحفظ الهيكل العظمي فقط (لا صورة لك).',
    'home.advanced': 'خيارات متقدمة',
    'home.editProfile': 'تعديل الملف الشخصي',
    'home.setupHint': 'ضع الهاتف واقفاً على بعد مترين تقريباً. يجب أن يظهر جسمك بالكامل على الشاشة.',
    'banner.prototype': 'نموذج أولي — التمارين لم يُصادق عليها سريرياً بعد',
    'done.titleNone': 'تم إيقاف الجلسة.',
    'session.finish': 'إنهاء',
    'app.name': "العلاج الطبيعي في المنزل",
    'app.tag': "نموذج أولي",
    'profile.optional': "(اختياري)",
    'areaHint.shoulder': "تمارين في وضعية الجلوس",
    'areaHint.knee': "جلوس، وقوف، استلقاء",
    'areaHint.hip': "وقوف واستلقاء",
    'areaHint.ankle': "جلوس ووقوف",
    'areaHint.back': "غالباً في وضعية الجلوس",
    'areaHint.other': "تمارين في وضعية الجلوس",
    'position.seated': "جلوس",
    'position.standing': "وقوف",
    'position.lying': "استلقاء",
    'status.showUpperBody': "اجلس مقابل الهاتف بحيث يظهر الجزء العلوي من جسمك",
    'home.setupHintSeated': "ضع الهاتف واقفاً على طاولة على بعد متر ونصف إلى مترين، واجلس مقابله. يجب أن تظهر ذراعاك والجزء العلوي من جسمك. ذراع واحدة أو الاثنتان: كلاهما يُحتسب.",
    'home.programTitle': "برنامج اليوم",
    'home.repsEach': "{reps} تكرارات",
    'home.language': "اللغة",
    'session.exerciseOf': "التمرين {n}/{total}",
    'session.skip': "التالي",
    'between.eyebrow': "أحسنت — التمرين التالي",
    'between.countdown': "استئناف تلقائي خلال {s} ث",
    'between.go': "أنا جاهز",
    'done.perExercise': "تفاصيل كل تمرين",
    'done.repsShort': "تكرار",
    'done.notDone': "لم يُنجز",

    'advanced.eyebrow': 'خيارات متقدمة',
    'advanced.title': 'اختر تمريناً',
    'advanced.lead': 'ضع الهاتف على طاولة، على بعد مترين تقريباً.',
    'advanced.exercise': 'التمرين',
    'advanced.reps': 'التكرارات',
    'advanced.start': 'ابدأ',
    'advanced.calibrate': 'معايرة هذا التمرين',
    'advanced.back': 'رجوع',

    'status.preparing': 'التحضير…',
    'status.stepBack': 'تراجع قليلاً، يجب أن أرى جسمك بالكامل',
    'status.holdStill': 'لا تتحرك…',
    'status.ready': 'جاهز',
    'status.calibrateReady': 'قم بـ 5 إلى 8 تكرارات بوتيرتك الخاصة',
    'status.lost': 'لم أعد أراك',
    'status.cameraError': 'خطأ في الكاميرا: {message}',

    'error.cameraDenied': 'تم رفض الوصول إلى الكاميرا. فعّل الكاميرا من إعدادات المتصفح.',
    'error.cameraNotFound': 'لم يتم العثور على كاميرا على هذا الجهاز.',
    'error.insecureContext': 'تتطلب الكاميرا HTTPS. افتح الصفحة عبر https أو على localhost.',

    'record.start': 'تسجيل',
    'record.stop': 'إيقاف',
    'record.notePrompt': 'ملاحظة حول هذا التسجيل؟',
    'debug.label': 'تفاصيل',

    'done.eyebrow': 'انتهت الجلسة',
    'done.title': 'جلسة رائعة.',
    'done.reps': 'تكرارات',
    'done.quality': 'الجودة',
    'done.duration': 'المدة',
    'done.romLabel': 'مدى الحركة المقدَّر',
    'done.romDisclaimer': 'قيمة تقريبية من الكاميرا — وليست قياساً طبياً.',
    'done.cuesTitle': 'الملاحظات المُعطاة',
    'done.again': 'جلسة جديدة',

    'replay.title': 'إعادة مشاهدة الجلسة',
    'replay.hint': 'إعادة تشغيل الهيكل العظمي المسجَّل — لا تُحفظ أي صورة لك.',
    'replay.play': 'تشغيل',
    'replay.pause': 'إيقاف مؤقت',
    'consent.eyebrow': "قبل أن تبدأ",
    'consent.title': "بياناتك بوضوح",
    'consent.lead': "يتابعك {center} بهذا التطبيق. إليك ما يحدث لجلساتك.",
    'consent.whatTitle': "ما يُرسَل",
    'consent.what': "حركة هيكلك (نقاط فقط، دون أي صورة لك)، وعدد التكرارات وجودتها. فيديو الكاميرا فقط إذا اخترت ذلك قبل الجلسة.",
    'consent.whoTitle': "من يراها",
    'consent.who': "أخصائي العلاج الطبيعي وفريق {center}. لا أحد غيرهم.",
    'consent.whereTitle': "أين وإلى متى",
    'consent.where': "على خوادم في أوروبا، طوال متابعة مركزك لإعادة تأهيلك. يمكن لأخصائي العلاج أن يسلّمك كل بياناتك أو يحذفها بطلب منك.",
    'consent.choiceTitle': "اختيارك",
    'consent.choice': "يمكنك سحب موافقتك في أي وقت من الصفحة الرئيسية للتطبيق.",
    'consent.read': "قراءة سياسة الخصوصية كاملة",
    'consent.accept': "أوافق",
    'consent.refuse': "أرفض",
    'consent.refuseConfirm': "بدون موافقتك لا يمكن إرسال جلساتك إلى أخصائي العلاج وسيتم تسجيل خروجك. متابعة؟",
    'consent.refused': "لقد رفضت: لم يُرسل أي شيء. تحدّث مع أخصائي العلاج إذا غيّرت رأيك.",
    'home.privacy': "الخصوصية",
    'home.withdraw': "سحب موافقتي",
    'home.withdrawConfirm': "سحب موافقتك؟ لن يُرسل أي شيء بعد الآن وسيتم تسجيل خروجك. لحذف ما أُرسل سابقاً، اطلب ذلك من أخصائي العلاج.",
    'home.withdrawn': "تم سحب الموافقة. تم تسجيل خروجك.",
    'home.signoutConfirm': "تسجيل الخروج من هذا الهاتف؟ ستحتاج إلى الرمز أو الرابط أو كلمة المرور للعودة.",
    'history.reviewed': "قيّمها أخصائي العلاج",
    'home.followedBy': "بمتابعة {center}",
    'home.noProgram': "لم يُعدّ أخصائي العلاج برنامجك بعد. سيظهر هنا.",
    'home.waiting': "البرنامج قيد الإعداد",
    'home.doneTodayNext': "أحسنت، أنجزت جلسة اليوم. الجلسة القادمة: {date}.",
    'home.doneToday': "أحسنت، أنجزت جلسة اليوم.",
    'home.doneTitle': "تمت جلسة اليوم",
    'home.restDayNext': "لا جلسة مقررة اليوم. القادمة: {date}. يمكنك القيام بجلسة رغم ذلك.",
    'home.restDay': "لا جلسة مقررة اليوم.",
    'home.restTitle': "يوم راحة",
    'home.signout': "تسجيل الخروج",
    'feedback.from': "قيّم {name} جلستك",
    'feedback.yourPhysio': "أخصائي العلاج",
    'feedback.about': "جلسة {date}",
    'feedback.status.good': "جلسة ممتازة، واصل هكذا.",
    'feedback.status.watch': "جلسة جيدة — بعض النقاط تحتاج انتباهاً.",
    'feedback.status.adjust': "سيتم تعديل برنامجك.",
    'done.sending': "جارٍ الإرسال إلى {center}…",
    'done.sendingVideo': "جارٍ إرسال الفيديو… {p}٪",
    'done.sent': "أُرسلت إلى {center} ✓",
    'done.queued': "محفوظة — ستُرسل إلى أخصائي العلاج عند عودة الاتصال",
    'done.sendFailed': "محفوظة على هذا الهاتف، فشل الإرسال",
    'welcome.eyebrow': "إعادة التأهيل في المنزل",
    'welcome.title': "مرحباً بك",
    'welcome.lead': "أعطاك أخصائي العلاج وسيلة دخول. اختر ما لديك.",
    'welcome.qrTitle': "لديّ رمز QR أو رابط",
    'welcome.qrText': "امسح رمز QR بكاميرا الهاتف، أو افتح الرابط الذي وصلك. سيفتح التطبيق مباشرة على برنامجك.",
    'welcome.codeTitle': "لديّ رمز من 6 أرقام",
    'welcome.codeGo': "تأكيد الرمز",
    'welcome.emailTitle': "لديّ بريد إلكتروني وكلمة مرور",
    'welcome.emailPh': "البريد الإلكتروني",
    'welcome.passwordPh': "كلمة المرور",
    'welcome.emailGo': "تسجيل الدخول",
    'welcome.pro': "أنا أخصائي علاج طبيعي ← المساحة المهنية",
    'welcome.demo': "التجربة دون حساب (عرض)",
    'welcome.codeShort': "الرمز مكوّن من 6 أرقام.",
    'welcome.emailMissing': "أدخل بريدك الإلكتروني وكلمة المرور.",
    'welcome.tooMany': "محاولات كثيرة. أعد المحاولة بعد 15 دقيقة.",
    'welcome.badCode': "هذا الرمز غير صالح أو منتهي الصلاحية. اطلب رمزاً جديداً من أخصائي العلاج.",
    'welcome.badLink': "هذا الرابط لم يعد صالحاً. اطلب رابطاً جديداً من أخصائي العلاج.",
    'welcome.badEmail': "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    'error.generic': "حدث خطأ. أعد المحاولة.",
    'error.offline': "لا يوجد اتصال بالإنترنت.",
    'session.set': "المجموعة {n}/{of}",
    'nav.history': "جلساتي",
    'history.back': "→ جلساتي",
    'history.title': "جلساتي",
    'history.lead': "جلساتك، محفوظة على هذا الهاتف.",
    'history.emptyTitle': "لا توجد جلسات بعد",
    'history.emptyLead': "تُحفظ هنا كل جلسة مكتملة، مع تقدّمك يوماً بعد يوم.",
    'history.reps': "{n} تكرارات",
    'history.exercises': "{done}/{total} تمارين",
    'history.video': "فيديو",
    'history.sessionOne': "جلسة",
    'history.sessionMany': "جلسات",
    'history.thisWeek': "هذا الأسبوع",
    'history.trendTitle': "جودة الحركة",
    'history.trendUp': "+{n} نقطة منذ البداية",
    'history.trendDown': "−{n} نقطة منذ البداية",
    'history.trendFlat': "مستقرة",
    'history.trendHint': "سيظهر منحنى تقدّمك ابتداءً من الجلسة الثانية.",
    'home.lastSession': "آخر جلسة · {when}",
    'home.weekOne': "{n} جلسة هذا الأسبوع",
    'home.weekMany': "{n} جلسات هذا الأسبوع",
    'done.saving': "جارٍ الحفظ…",
    'done.saved': "تم حفظ الجلسة على هذا الهاتف",
    'done.saveFailed': "تعذّر الحفظ (تصفّح خاص؟)",
    'done.stored': "محفوظة بتاريخ {date}",
    'done.delete': "حذف هذه الجلسة",
    'done.deleteConfirm': "حذف هذه الجلسة نهائياً من هذا الهاتف؟",
    'done.deleted': "تم حذف الجلسة",
    'replay.position': "الموضع في الفيديو",
    'replay.speed': "سرعة التشغيل",
    'setup.shoulders': "الكتفان",
    'setup.elbows': "المرفقان",
    'setup.wrists': "اليدان",
    'setup.hips': "الوركان",
    'setup.knees': "الركبتان",
    'setup.ankles': "الكاحلان",
    'share.title': "مشاركة مع أخصائي العلاج",
    'share.lead': "أنت من يختار ما يُرسَل ولمن. لا يُرسل أي شيء تلقائياً.",
    'share.image': "ملخص في صورة",
    'share.imageMeta': "صفحة واضحة، جاهزة لواتساب",
    'share.clip': "ملخص + فيديو الهيكل",
    'share.clipMeta': "أفضل تكرار لك، دون أي صورة لك",
    'share.clipPreparing': "جارٍ تحضير الفيديو… {p}٪",
    'share.camera': "فيديو الكاميرا",
    'share.cameraMeta': "مسجّل بموافقتك",
    'share.text': "نص فقط",
    'share.textMeta': "الأرقام الأساسية في بضعة أسطر",
    'share.close': "إغلاق",
    'share.downloaded': "تم تنزيل الملفات — أرفقها برسالة إلى أخصائي العلاج.",
    'share.sent': "تمت المشاركة",
    'clip.bestRep': "أفضل تكرار",
    'img.skeletonOnly': "الهيكل فقط — دون أي صورة للمريض",
    'img.smallPrint': "قيم تقريبية من الكاميرا. تمارين في طور المسودة، وحدودها بانتظار مصادقة أخصائي العلاج.",
    'voice.missing': "لا يوجد صوت مثبّت لهذه اللغة على هذا الهاتف: تظهر التعليمات على الشاشة.",
    'home.trustPrivate': 'لا فيديو دون موافقتك',
    'home.trustVoice': 'توجيه صوتي في كل حركة',
    'home.trustPhysio': 'نتائج جاهزة لأخصائي العلاج الطبيعي',
    'done.exercisesDone': 'تمارين',
    'done.leftArm': 'الذراع اليسرى',
    'done.rightArm': 'الذراع اليمنى',
    'done.romChart': 'مدى الحركة في كل تكرار',
    'done.qualityChart': 'جودة كل تكرار',
    'done.goal': 'الهدف',
    'done.share': 'مشاركة مع أخصائي العلاج',
    'done.shareCopied': 'تم نسخ الملخص — الصقه في رسالة إلى أخصائي العلاج.',
    'done.shareHeading': 'ملخص الجلسة — العلاج الطبيعي في المنزل',
    'done.noCues': 'لم يلزم أي تصحيح: حركات متقنة.',
    'done.tooFast': 'حركات سريعة جداً (لم تُحتسب)',
    'done.correctionsHint': 'تساعد هذه الملاحظات أخصائي العلاج على تعديل البرنامج.',
    'done.tracking': 'تتبع الكاميرا',

    'video.title': 'فيديو الجلسة',
    'video.hint': 'سُجِّل بموافقتك، لأخصائي العلاج الطبيعي.',
    'video.share': 'مشاركة مع أخصائي العلاج الطبيعي',
    'video.download': 'تنزيل',

    'cal.eyebrow': 'المعايرة',
    'cal.title': 'مُعايَر خصيصاً لك.',
    'cal.restAngle': 'زاوية الراحة',
    'cal.peakAngle': 'أقصى زاوية',
    'cal.movements': 'الحركات',
    'cal.impossible': 'تعذّرت المعايرة.',
    'cal.verdictOk': 'تم التحقق: بهذه القيم، يحسب المحرك {reps} تكراراً، وهو بالضبط ما يحتويه التسجيل.',
    'cal.verdictBad':
      'يلزم إعادة النظر: يحسب المحرك {reps} تكراراً بينما يحتوي التسجيل على {expected}. أعد التسجيل قبل استخدام هذه القيم.',
    'cal.warningsTitle': 'ملاحظات',
    'cal.definitionLabel': 'التعريف المُعايَر',
    'cal.copy': 'نسخ',
    'cal.copied': 'تم النسخ',
    'cal.copyDenied': 'رفض المتصفح النسخ. استخدم «تنزيل».',
    'cal.download': 'تنزيل',
    'cal.back': 'رجوع',

    'nav.back': '→ رجوع',
  },

  en: {
    'lang.prompt': 'Choose your language',
    'lang.fr': 'Français',
    'lang.ar': 'العربية',
    'lang.en': 'English',

    'profile.eyebrow': 'Before we start',
    'profile.title': "Welcome",
    'profile.lead': "Enter your first name to begin.",
    'profile.name': 'Your first name',
    'profile.namePlaceholder': 'e.g. Sarah',
    'profile.age': 'Age',
    'profile.area': 'Rehabilitation area',
    'profile.prescriber': 'Who prescribed this programme?',
    'profile.continue': 'Continue',
    'profile.back': 'Back',
    'area.knee': 'Knee',
    'area.hip': 'Hip',
    'area.ankle': 'Ankle',
    'area.back': 'Back',
    'area.shoulder': "Shoulder and arm",
    'area.other': 'Other',
    'prescriber.physio': 'Physiotherapist',
    'prescriber.doctor': 'Doctor',
    'prescriber.center': 'Rehabilitation centre',
    'prescriber.other': 'Other',

    'home.greeting': 'Hello {name}',
    'home.ready': 'Your session is ready',
    'home.sessionInfo': '{count} exercises · about {minutes} min',
    'home.start': 'Start session',
    'home.videoConsent': 'Record a video for my physiotherapist',
    'home.videoConsentHint': 'Optional. Without this, only the skeleton (no image of you) is kept.',
    'home.advanced': 'Advanced options',
    'home.editProfile': 'Edit profile',
    'home.setupHint': 'Stand the phone upright about 2 metres away. Your whole body should be visible on screen.',
    'banner.prototype': 'Prototype — exercises not yet clinically validated',
    'done.titleNone': 'Session stopped.',
    'session.finish': 'Finish',
    'app.name': "Home physio",
    'app.tag': "Prototype",
    'profile.optional': "(optional)",
    'areaHint.shoulder': "Seated exercises",
    'areaHint.knee': "Seated, standing, lying",
    'areaHint.hip': "Standing and lying",
    'areaHint.ankle': "Seated and standing",
    'areaHint.back': "Mostly seated",
    'areaHint.other': "Seated exercises",
    'position.seated': "Seated",
    'position.standing': "Standing",
    'position.lying': "Lying down",
    'status.showUpperBody': "Sit facing the phone with your upper body in view",
    'home.setupHintSeated': "Stand the phone on a table 1.5–2 metres away and sit facing it. Your arms and upper body should be visible. One arm or both — either counts.",
    'home.programTitle': "Today's programme",
    'home.repsEach': "{reps} repetitions",
    'home.language': "Language",
    'session.exerciseOf': "Exercise {n}/{total}",
    'session.skip': "Next",
    'between.eyebrow': "Well done — next exercise",
    'between.countdown': "Starting automatically in {s}s",
    'between.go': "I'm ready",
    'done.perExercise': "By exercise",
    'done.repsShort': "reps",
    'done.notDone': "not done",

    'advanced.eyebrow': 'Advanced options',
    'advanced.title': 'Choose an exercise',
    'advanced.lead': 'Place the phone on a table, about two metres away.',
    'advanced.exercise': 'Exercise',
    'advanced.reps': 'Repetitions',
    'advanced.start': 'Start',
    'advanced.calibrate': 'Calibrate this exercise',
    'advanced.back': 'Back',

    'status.preparing': 'Getting ready…',
    'status.stepBack': 'Step back — I need to see your whole body',
    'status.holdStill': 'Hold still…',
    'status.ready': 'Ready',
    'status.calibrateReady': 'Do 5 to 8 repetitions at your own pace',
    'status.lost': "I can't see you anymore",
    'status.cameraError': 'Camera error: {message}',

    'error.cameraDenied': 'Camera access denied. Allow the camera in your browser settings.',
    'error.cameraNotFound': 'No camera was found on this device.',
    'error.insecureContext': 'The camera requires HTTPS. Open this page over https or on localhost.',

    'record.start': 'Record',
    'record.stop': 'Stop',
    'record.notePrompt': 'Note for this recording?',
    'debug.label': 'Details',

    'done.eyebrow': 'Session complete',
    'done.title': 'Nice work.',
    'done.reps': 'repetitions',
    'done.quality': 'quality',
    'done.duration': 'duration',
    'done.romLabel': 'Estimated range',
    'done.romDisclaimer': 'An estimate from the camera — not a clinical measurement.',
    'done.cuesTitle': 'Reminders given',
    'done.again': 'New session',

    'replay.title': 'Watch the session again',
    'replay.hint': 'Replays the recorded skeleton — no image of you is ever stored.',
    'replay.play': 'Play',
    'replay.pause': 'Pause',
    'consent.eyebrow': "Before you start",
    'consent.title': "Your data, plainly",
    'consent.lead': "{center} follows you with this app. Here is what happens with your sessions.",
    'consent.whatTitle': "What is sent",
    'consent.what': "Your skeleton's movement (points, no image of you), the number of repetitions and their quality. The camera video only if you tick the box before a session.",
    'consent.whoTitle': "Who sees it",
    'consent.who': "Your physiotherapist and the {center} team. Nobody else.",
    'consent.whereTitle': "Where and for how long",
    'consent.where': "On servers in Europe, for as long as your centre follows your rehab. Your physio can give you everything or erase it all on request.",
    'consent.choiceTitle': "Your choice",
    'consent.choice': "You can withdraw your agreement at any time, from the app’s home screen.",
    'consent.read': "Read the full privacy policy",
    'consent.accept': "I agree",
    'consent.refuse': "I refuse",
    'consent.refuseConfirm': "Without your agreement your sessions cannot be sent to your physio and you will be signed out. Continue?",
    'consent.refused': "You refused: nothing was sent. Talk to your physio if you change your mind.",
    'home.privacy': "Privacy",
    'home.withdraw': "Withdraw my agreement",
    'home.withdrawConfirm': "Withdraw your agreement? Nothing more will be sent and you will be signed out. To erase what was already sent, ask your physio.",
    'home.withdrawn': "Agreement withdrawn. You are signed out.",
    'home.signoutConfirm': "Sign out of this phone? You will need your code, link or password to come back.",
    'history.reviewed': "Reviewed by your physio",
    'home.followedBy': "Followed by {center}",
    'home.noProgram': "Your physiotherapist has not set your programme yet. It will appear here.",
    'home.waiting': "Programme on its way",
    'home.doneTodayNext': "Well done, today is done. Next session: {date}.",
    'home.doneToday': "Well done, today is done.",
    'home.doneTitle': "Today’s session done",
    'home.restDayNext': "No session planned today. Next: {date}. You can still do one.",
    'home.restDay': "No session planned today.",
    'home.restTitle': "Rest day",
    'home.signout': "Sign out",
    'feedback.from': "{name} reviewed your session",
    'feedback.yourPhysio': "Your physio",
    'feedback.about': "Session {date}",
    'feedback.status.good': "Very good session, keep it up.",
    'feedback.status.watch': "Good session — a few points to watch.",
    'feedback.status.adjust': "Your programme will be adjusted.",
    'done.sending': "Sending to {center}…",
    'done.sendingVideo': "Sending the video… {p}%",
    'done.sent': "Sent to {center} ✓",
    'done.queued': "Saved — will be sent to your physio when you are back online",
    'done.sendFailed': "Saved on this phone, sending failed",
    'welcome.eyebrow': "Rehab at home",
    'welcome.title': "Welcome",
    'welcome.lead': "Your physiotherapist gave you a way in. Choose the one you have.",
    'welcome.qrTitle': "I have a QR code or a link",
    'welcome.qrText': "Scan the QR code with your phone’s camera, or open the link you received. The app opens straight on your programme.",
    'welcome.codeTitle': "I have a 6-digit code",
    'welcome.codeGo': "Use this code",
    'welcome.emailTitle': "I have an email and password",
    'welcome.emailPh': "Email address",
    'welcome.passwordPh': "Password",
    'welcome.emailGo': "Sign in",
    'welcome.pro': "I am a physiotherapist → Pro space",
    'welcome.demo': "Try without an account (demo)",
    'welcome.codeShort': "The code has 6 digits.",
    'welcome.emailMissing': "Enter your email and password.",
    'welcome.tooMany': "Too many attempts. Try again in 15 minutes.",
    'welcome.badCode': "This code is not valid or has expired. Ask your physio for a new one.",
    'welcome.badLink': "This link is no longer valid. Ask your physio for a new one.",
    'welcome.badEmail': "Wrong email or password.",
    'error.generic': "Something went wrong. Please try again.",
    'error.offline': "No internet connection.",
    'session.set': "set {n}/{of}",
    'nav.history': "My sessions",
    'history.back': "← My sessions",
    'history.title': "My sessions",
    'history.lead': "Your sessions, saved on this phone.",
    'history.emptyTitle': "No sessions yet",
    'history.emptyLead': "Every finished session is saved here, with your progress over the days.",
    'history.reps': "{n} repetitions",
    'history.exercises': "{done}/{total} exercises",
    'history.video': "video",
    'history.sessionOne': "session",
    'history.sessionMany': "sessions",
    'history.thisWeek': "this week",
    'history.trendTitle': "Movement quality",
    'history.trendUp': "+{n} pts since the start",
    'history.trendDown': "−{n} pts since the start",
    'history.trendFlat': "Steady",
    'history.trendHint': "Your progress curve appears from the second session.",
    'home.lastSession': "Last session · {when}",
    'home.weekOne': "{n} session this week",
    'home.weekMany': "{n} sessions this week",
    'done.saving': "Saving…",
    'done.saved': "Session saved on this phone",
    'done.saveFailed': "Could not save (private browsing?)",
    'done.stored': "Saved on {date}",
    'done.delete': "Delete this session",
    'done.deleteConfirm': "Permanently delete this session from this phone?",
    'done.deleted': "Session deleted",
    'replay.position': "Playback position",
    'replay.speed': "Playback speed",
    'setup.shoulders': "Shoulders",
    'setup.elbows': "Elbows",
    'setup.wrists': "Hands",
    'setup.hips': "Hips",
    'setup.knees': "Knees",
    'setup.ankles': "Ankles",
    'share.title': "Share with my physio",
    'share.lead': "You choose what to send, and to whom. Nothing is sent automatically.",
    'share.image': "Summary image",
    'share.imageMeta': "One clear page, ready for WhatsApp",
    'share.clip': "Summary + skeleton video",
    'share.clipMeta': "Your best repetition, with no image of you",
    'share.clipPreparing': "Preparing the video… {p}%",
    'share.camera': "Camera video",
    'share.cameraMeta': "Recorded with your consent",
    'share.text': "Text only",
    'share.textMeta': "The key numbers, in a few lines",
    'share.close': "Close",
    'share.downloaded': "Files downloaded — attach them to a message for your physio.",
    'share.sent': "Shared",
    'clip.bestRep': "Best repetition",
    'img.skeletonOnly': "Skeleton only — no image of the patient",
    'img.smallPrint': "Camera estimates. Draft exercises: thresholds pending physiotherapist validation.",
    'voice.missing': "No voice installed for this language on this phone: instructions are shown on screen.",
    'home.trustPrivate': 'No video without your consent',
    'home.trustVoice': 'Spoken guidance on every move',
    'home.trustPhysio': 'Results ready for your physio',
    'done.exercisesDone': 'exercises',
    'done.leftArm': 'Left arm',
    'done.rightArm': 'Right arm',
    'done.romChart': 'Range on each repetition',
    'done.qualityChart': 'Quality of each repetition',
    'done.goal': 'goal',
    'done.share': 'Share with my physio',
    'done.shareCopied': 'Summary copied — paste it into a message to your physio.',
    'done.shareHeading': 'Session summary — Home physio',
    'done.noCues': 'No corrections needed: well-controlled movements.',
    'done.tooFast': 'Too fast (not counted)',
    'done.correctionsHint': 'These reminders help your physio adjust the programme.',
    'done.tracking': 'camera tracking',

    'video.title': 'Session video',
    'video.hint': 'Recorded with your consent, for your physiotherapist.',
    'video.share': 'Share with my physiotherapist',
    'video.download': 'Download',

    'cal.eyebrow': 'Calibration',
    'cal.title': 'Tuned to you.',
    'cal.restAngle': 'resting angle',
    'cal.peakAngle': 'peak angle',
    'cal.movements': 'movements',
    'cal.impossible': 'Calibration could not be completed.',
    'cal.verdictOk':
      'Verified: with these values, the engine counts {reps} repetitions — exactly what the recording contains.',
    'cal.verdictBad':
      'Needs another try: the engine counts {reps} repetitions, but the recording contains {expected}. Record again before using these values.',
    'cal.warningsTitle': 'Notes',
    'cal.definitionLabel': 'Calibrated definition',
    'cal.copy': 'Copy',
    'cal.copied': 'Copied',
    'cal.copyDenied': 'The browser refused the copy. Use "Download" instead.',
    'cal.download': 'Download',
    'cal.back': 'Back',

    'nav.back': '← Back',
  },
};

const STORAGE_KEY = 'kine.locale.v1';

let current: Locale = 'fr';

export function getLocale(): Locale {
  return current;
}

export function loadStoredLocale(): Locale | null {
  const v = localStorage.getItem(STORAGE_KEY);
  return v && (LOCALES as string[]).includes(v) ? (v as Locale) : null;
}

/** Sets the active locale, persists it, and flips document dir/lang for RTL. */
export function setLocale(locale: Locale): void {
  current = locale;
  localStorage.setItem(STORAGE_KEY, locale);
  document.documentElement.lang = locale;
  document.documentElement.dir = RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = STRINGS[current][key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}

/** Applies t() to every element carrying a data-i18n key. Call after any locale change. */
export function applyI18n(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n as Key;
    el.textContent = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAria as Key));
  }
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) {
    const key = el.dataset.i18nPlaceholder as Key;
    el.placeholder = t(key);
  }
}

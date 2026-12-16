// Privacy policy, terms of use and health and safety notice, shown in
// Settings -> About. Written for how Jim works today: no accounts, no servers
// of its own, no analytics; everything is stored on the device, and data only
// leaves it as a file the user exports or a report the user chooses to send.
//
// If any of that changes (accounts, sync, analytics, paid features, Apple
// Health), these texts must change first, and LEGAL_UPDATED with them.
//
// Not reviewed by a lawyer yet: do that before a public release.

export const LEGAL_UPDATED = '16 December 2026';

export type Block = string | { list: string[] };

export interface LegalSection {
  heading: string;
  body: Block[];
}

export interface LegalDocument {
  id: LegalDocId;
  title: string;
  /** One line under the title in Settings -> About. */
  summary: string;
  intro: string;
  sections: LegalSection[];
}

export type LegalDocId = 'privacy' | 'terms' | 'safety';
export const LEGAL_DOC_IDS: LegalDocId[] = ['privacy', 'terms', 'safety'];

/** How people reach the developer, worded for the support address being set or not. */
function contactLine(supportEmail: string): string {
  return supportEmail
    ? `Email ${supportEmail}, or use Report a problem in Settings, About.`
    : 'Use Report a problem in Settings, About. It lets you check the report and choose how to send it.';
}

function privacy(supportEmail: string): LegalDocument {
  return {
    id: 'privacy',
    title: 'Privacy policy',
    summary: 'Jim collects no personal data',
    intro:
      'Jim is a workout log that keeps everything on your device. It has no accounts, no advertising, no analytics and no tracking, and it does not send your workouts or any other personal data to the developer or to anyone else.',
    sections: [
      {
        heading: 'What Jim stores, and where',
        body: [
          'Everything you enter is saved in the app’s own storage on this device only:',
          {
            list: [
              'workouts, sets, notes and calendar notes',
              'exercises, templates, folders, gyms and their equipment',
              'your bodyweight log, if you use it',
              'your settings',
              'an error log of crashes and failed checks (app version, device and browser type, the screen and the error message; never your workouts, notes or anything you typed)',
            ],
          },
          'In the iPhone app, Jim also saves an automatic backup copy of all of this once a day, keeping the last 7 days, in its own folder on the device (shown in the Files app under On My iPhone, Jim). They are deleted by Reset all data or when you remove the app.',
          'None of this is sent anywhere by Jim. The developer cannot see, access or recover it. If you back up your phone with iCloud Backup or to a computer, iOS includes Jim\u2019s data in those backups, as it does for every app; those backups are controlled by you and Apple.',
        ],
      },
      {
        heading: 'Health information',
        body: [
          'Your bodyweight and training history are information about your health. They are treated like everything else in Jim: kept on your device and never sent anywhere by the app.',
        ],
      },
      {
        heading: 'Files you export',
        body: [
          'Export JSON backup, Export CSV and sharing a workout recap create files or images on your device. Where they go next is your choice, for example Files, iCloud Drive, email or a messaging app. Once you send a file somewhere, that service’s own privacy terms apply to it.',
          'Importing a backup reads the file you pick and saves its contents on this device. It is not uploaded anywhere.',
        ],
      },
      {
        heading: 'Error reports',
        body: [
          'Jim never sends error reports on its own. If you choose to share one, you see its full contents first and pick how to send it. It contains the error log described above.',
          'If you send a report or a message to the developer, the developer receives the report and whatever comes with your message, such as your email address. This is used only to answer you and fix the problem, and is deleted once it is no longer needed for that, at the latest 12 months after the issue is closed. It is never sold or shared.',
        ],
      },
      {
        heading: 'Downloads and hosting',
        body: [
          'Exercise photos and app updates are downloaded from the server that hosts Jim. Like any web server, the hosting provider receives the technical details needed to deliver them, such as your IP address and device type, and may keep them in its logs for security. The developer does not use these logs to identify or track anyone.',
          'Links to photo sources and licences open other websites, which have their own privacy policies.',
        ],
      },
      {
        heading: 'Your rights and choices',
        body: [
          {
            list: [
              'See and change your data: it is all in the app.',
              'Take it with you: Settings, Data, Export JSON backup or Export CSV.',
              'Delete it: Settings, Reset all data, or remove the app. Back up first if you want to keep anything, because it cannot be recovered.',
              'For anything you sent the developer, you can ask for a copy, a correction or deletion.',
            ],
          },
          'If you are in the European Union or the United Kingdom, you also have the right to complain to your data protection authority.',
        ],
      },
      {
        heading: 'Children',
        body: ['Jim is not directed at children under 16.'],
      },
      {
        heading: 'Changes',
        body: [
          'If Jim ever adds accounts, sync, analytics or anything else that would send data off your device, this policy will be updated before that happens, and you will be asked first wherever the law requires it. The date below shows the latest version.',
        ],
      },
      {
        heading: 'Contact',
        body: [contactLine(supportEmail)],
      },
    ],
  };
}

function terms(supportEmail: string): LegalDocument {
  return {
    id: 'terms',
    title: 'Terms of use',
    summary: 'Using Jim, your data, and limits of liability',
    intro: 'These terms apply when you use Jim. By using the app you agree to them.',
    sections: [
      {
        heading: 'Using Jim',
        body: [
          'Jim is free to use for your own personal, non-commercial purposes. Jim, including its code, design, icons, illustrations and exercise guides, is protected by copyright. All rights are reserved. You may not copy, modify, distribute, sell or rent the app or its content, except where the law expressly allows it.',
          'If you got Jim from an app store, that store’s standard terms for apps (such as Apple’s Licensed Application End User License Agreement) also apply. Where they conflict with these terms, the store’s terms win.',
          'Photos and open-source components made by others are used under their own licences, listed in Credits and licences.',
        ],
      },
      {
        heading: 'Your data is yours, and your responsibility',
        body: [
          'Everything you log belongs to you and is stored only on your device. The developer has no copy and cannot restore it. Data can be lost if you remove the app, reset the device, clear its storage or lose the device. Export a backup regularly (Settings, Data, Export JSON backup) and keep it somewhere safe.',
        ],
      },
      {
        heading: 'Not medical advice',
        body: [
          'Jim is a logging tool, not a medical device, doctor, physiotherapist or coach. Its suggestions are estimates calculated from your own logs. Read Health and safety before you rely on them. You train at your own risk.',
        ],
      },
      {
        heading: 'No warranty',
        body: [
          'Jim is provided “as is” and “as available”. As far as the law allows, there is no warranty that it will be error-free, available at all times, or that its calculations, records, estimates or suggestions are accurate or suitable for you.',
        ],
      },
      {
        heading: 'Limitation of liability',
        body: [
          'As far as the law allows, the developer is not liable for any injury, loss of data, or indirect or consequential loss arising from using Jim or relying on it.',
          'Nothing in these terms limits liability that cannot be limited by law, such as for death or personal injury caused by negligence, or for fraud, and nothing in them affects your statutory rights as a consumer.',
        ],
      },
      {
        heading: 'Changes to Jim and these terms',
        body: [
          'Jim may change, gain or lose features, or stop being offered. Future paid features, if any, will be described before you buy them and may come with their own terms. If these terms change, the new version will be shown here with a new date.',
        ],
      },
      {
        heading: 'Contact',
        body: [contactLine(supportEmail)],
      },
    ],
  };
}

const safety: LegalDocument = {
  id: 'safety',
  title: 'Health and safety',
  summary: 'Suggestions are estimates, not advice',
  intro:
    'Strength training carries a risk of injury. Jim helps you log and review your training. It does not know your health, your technique, your equipment or how you feel on the day.',
  sections: [
    {
      heading: 'Before you start',
      body: [
        'Talk to a doctor before starting or significantly changing an exercise programme, especially if you have a heart condition, high blood pressure, an injury, a chronic condition, are pregnant or have recently given birth, or have not exercised in a long time.',
      ],
    },
    {
      heading: 'What Jim’s suggestions are',
      body: [
        'These features are worked out by simple formulas from what you have logged before:',
        {
          list: [
            'progression hints and the weights shown from your previous session',
            'comeback weights after a break',
            'warm-up sets and plate loading',
            'gym-to-gym weight conversions',
            'estimated one-rep maxes, records and trends',
            'insights in What works for you',
          ],
        },
        'They can be wrong, for example if a set was logged incorrectly or a machine differs from the one you used before. They are not personal advice. Always choose a weight you can lift safely with good form, and treat every suggestion as a starting point you are free to ignore.',
      ],
    },
    {
      heading: 'Exercise guides',
      body: [
        'The how-to steps, form cues and photos are general information, not personal coaching. If you are new to an exercise, learn it from a qualified coach.',
      ],
    },
    {
      heading: 'Train safely',
      body: [
        {
          list: [
            'Warm up, and increase weight gradually.',
            'Use safety bars, collars or a spotter for heavy barbell work.',
            'Check that equipment is in good condition and set up correctly.',
            'Stop straight away if you feel sharp pain, chest pain, dizziness or unusual shortness of breath, and get medical help if it does not pass.',
          ],
        },
      ],
    },
  ],
};

export function legalDocuments(supportEmail: string): Record<LegalDocId, LegalDocument> {
  return { privacy: privacy(supportEmail), terms: terms(supportEmail), safety };
}

export const COPYRIGHT_LINE = 'Jim. Copyright 2026. All rights reserved.';

import {
  BarChart3,
  BookOpenCheck,
  Building2,
  HeartHandshake,
  Landmark,
  Radar,
  type LucideIcon,
} from "lucide-react";

/*
 * The landing page's words (2026-11-19, second direction). EduBridge is positioned as the complete operating system
 * for schools: every major function of running a school on one connected set of records, with the intelligence on
 * top that tells an owner how the school is doing. Ghana is where it starts, not its boundary.
 *
 * Every statement here was checked against the product's code on 2026-11-19. Deliberately left out until they are
 * true: a student portal, behaviour indicators, languages other than English, Mobile Money outside Ghana, backups and
 * uptime guarantees, certifications, customer numbers and testimonials. Plan contents come from src/lib/pricing.ts;
 * prices are not shown because they are not final.
 */

export const HERO = {
  audience: "For school owners in Ghana and beyond.",
  title: "The complete operating system for schools.",
  tagline: "Built for Africa. Ready for the world.",
  lead: "Fees, academics, staff, parents and daily operations in one place, with early warning of what needs you.",
  pilot: "Your first term is free.",
};

/** The problems an owner lives with, each answered by what the product does. */
export const PROBLEMS: { problem: string; answer: string }[] = [
  {
    problem: "Is the school financially healthy?",
    answer: "Collections, balances and spending on one screen, with a forecast.",
  },
  {
    problem: "Which students are slipping?",
    answer: "Students who need attention, listed with the evidence.",
  },
  {
    problem: "Where is that record?",
    answer: "Registers, marks, fees, staff files and messages in one place.",
  },
  {
    problem: "Is anyone taking money?",
    answer:
      "Receipts cannot be altered, Mobile Money is confirmed with the network, and unusual activity is flagged.",
  },
  {
    problem: "Can I see it all without standing over staff?",
    answer: "Everyone works within their role, and sensitive actions are recorded.",
  },
];

export const PILLARS: { icon: LucideIcon; title: string; body: string; href: string }[] = [
  {
    icon: Radar,
    title: "Student intelligence",
    body: "Attendance and marks alerts, with support plans.",
    href: "#intelligence",
  },
  {
    icon: BarChart3,
    title: "Management insight",
    body: "Trends, forecasts and board summaries.",
    href: "#insight",
  },
  {
    icon: Landmark,
    title: "Finance and accountability",
    body: "Fees, Mobile Money, expenses and banking.",
    href: "#finance",
  },
  {
    icon: BookOpenCheck,
    title: "Academics",
    body: "Admissions to report cards, and a passport that travels.",
    href: "#academics",
  },
  {
    icon: Building2,
    title: "Operations",
    body: "Staff, payroll, transport, boarding, library and more.",
    href: "#operations",
  },
  {
    icon: HeartHandshake,
    title: "Families",
    body: "A parent view, SMS, WhatsApp and phone payments.",
    href: "#operations",
  },
];

export const INTELLIGENCE = {
  eyebrow: "Student intelligence",
  title: "Know who needs help while there is still time.",
  lead: "EduBridge reads the records your teachers already keep and shows who may be falling behind, and why.",
  points: [
    "Your own rules: low attendance, absences in a row, falling averages, failed subjects.",
    "Evidence, never a score or ranking. A teacher decides what it means.",
    "Support plans with actions and review dates.",
    "Seen only by the right staff, never by EduBridge support.",
  ],
};

export const INSIGHT = {
  eyebrow: "Management insight",
  title: "Decide from information, not guesswork.",
  lead: "The day's registers, marks and payments become the picture an owner and a board need.",
  points: [
    "Fees, balances, attendance and report cards, by school or campus.",
    "Trends across terms and levels.",
    "A collections forecast from your own past terms.",
    "A board summary ready to print, and an assistant that answers from your records.",
  ],
};

export const FINANCE = {
  eyebrow: "Finance and accountability",
  title: "See every cedi, from phone to bank.",
  lead: "Fees slip away through small gaps. EduBridge closes them.",
  points: [
    {
      title: "Receipts that cannot be altered",
      body: "Payments are never edited or deleted. Mistakes are reversed, and both stay on record.",
    },
    {
      title: "Mobile Money, confirmed",
      body: "A payment counts only once the network confirms the exact amount, and is checked again daily.",
    },
    {
      title: "Cash followed to the bank",
      body: "Cash and cheques stay against whoever took them until banked and matched.",
    },
    {
      title: "Spending with approval",
      body: "Expenses above your limit wait for the Proprietor.",
    },
    {
      title: "Warnings of unusual activity",
      body: "Many voids, reused references, late-night receipts, cash not banked after three days.",
    },
    {
      title: "One prompt for the family",
      body: "One approval pays for several children, with a receipt for each.",
    },
  ],
};

export const ACADEMICS = {
  eyebrow: "Academics",
  title: "The whole year, from application to report card.",
  lead: "One record of each student, so nothing is typed twice.",
  points: [
    "Online applications and fees, then enrolment into classes.",
    "Timetables, and registers on a phone, even offline.",
    "Assessments with your weights, and report cards printed or sent to parents.",
    "GES grading, BECE-style aggregates for JHS, WASSCE grades and electives for SHS.",
  ],
  passport: {
    title: "Student Passport",
    body: "When a child moves to another EduBridge school, their record goes too, with the family's consent. It is signed, so anyone can check it is genuine.",
  },
};

export const OPERATIONS = {
  eyebrow: "Operations",
  title: "Everything else that runs a school.",
  lead: "Add what you need, when you need it.",
  groups: [
    {
      title: "People",
      items: [
        "Staff records and documents",
        "Staff attendance and leave",
        "Payroll and payslips",
        "Roles for all staff",
      ],
    },
    {
      title: "Families",
      items: [
        "Parent view with phone sign-in",
        "SMS and WhatsApp announcements",
        "Events and consent forms",
        "Fee reminders with a balance link",
      ],
    },
    {
      title: "Campus",
      items: [
        "Visitors and student pickup",
        "Transport routes and trips",
        "Boarding houses and exeats",
        "Library loans and fines",
      ],
    },
    {
      title: "Administration",
      items: [
        "Stores, assets and repairs",
        "Purchase requests",
        "Safeguarding cases",
        "Several campuses, one school",
      ],
    },
  ],
};

export const TRUST = {
  eyebrow: "Trust",
  title: "Built for a school's most sensitive records.",
  lead: "What EduBridge does, in plain terms.",
  points: [
    {
      title: "Your records are your own",
      body: "Schools are kept apart by the database itself, and an automated check guards it.",
    },
    {
      title: "Everyone sees only their work",
      body: "Each role reaches only its own area, checked by the server on every request.",
    },
    {
      title: "A record of who did what",
      body: "Payments, voids, fee changes, marks and access go to a log no one can edit.",
    },
    {
      title: "Secure sign-in",
      body: "Two-step verification, on by default for the Proprietor and Accountant. Parents sign in with a phone code.",
    },
    {
      title: "Support only with permission",
      body: "EduBridge staff can open your school only while you allow it, and you see every page they open.",
    },
    {
      title: "Your data stays yours",
      body: "The Proprietor can download the school's records at any time.",
    },
  ],
};

export const WORLD = {
  eyebrow: "Built for Africa. Ready for the world.",
  title: "Set up for where your school is.",
  lead: "Country, currency, calendar and grading are settings. EduBridge begins in Ghana.",
  countries: [
    "Ghana",
    "Nigeria",
    "Kenya",
    "Uganda",
    "Tanzania",
    "Rwanda",
    "Zambia",
    "South Africa",
    "Côte d'Ivoire",
    "Senegal",
    "Cameroon",
  ],
  facts: [
    {
      title: "Curricula",
      body: "Templates for Ghana (GES), Kenya (CBE), Nigeria (UBE), francophone and British-style years.",
    },
    {
      title: "Money",
      body: "Bill in your own currency. Mobile Money runs in Ghana today.",
    },
    {
      title: "Calendars",
      body: "Your own terms and school days, with public holidays suggested.",
    },
    {
      title: "Grading",
      body: "Your own scales and weights, including BECE and WASSCE.",
    },
  ],
};

export const PRICING = {
  eyebrow: "Pricing",
  title: "Start with a free term.",
  body: "Priced per term by school size. Your first term is free.",
};

export const FAQ: { q: string; a: string }[] = [
  {
    q: "Do we need to install anything?",
    a: "No. It runs in the browser on phones, tablets and computers, and can be installed like an app.",
  },
  {
    q: "Does it work without internet?",
    a: "Registers do, and are sent when the network returns. The rest needs a connection.",
  },
  {
    q: "Can we bring our existing records?",
    a: "Yes. A guide helps you import students, classes, guardians and balances from a spreadsheet.",
  },
  {
    q: "How do parents pay?",
    a: "By Mobile Money, cash, cheque or bank, with a numbered receipt for every payment.",
  },
  {
    q: "Who can see our information?",
    a: "Only your staff, within their roles, and EduBridge support only while you allow it.",
  },
  {
    q: "Can we use our own grading and fees?",
    a: "Yes. You set scales, weights, fee items and amounts.",
  },
];

export const VISIT = {
  title: "Book a demo",
  body: "We will show you EduBridge at your school or on a call.",
};

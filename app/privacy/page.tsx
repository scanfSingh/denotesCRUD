import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import Logo from "@/app/components/Logo";
import { resolvedFlags } from "@/lib/export/enabled";
import { canRemoveCvInProfile } from "@/lib/privacy/cvRemoval";
import { getPublishedPrivacy } from "@/lib/privacy/settings";
import { publicPageMetadata } from "@/lib/seo/metadata";

const TITLE = "Privacy | denotes";
const DESCRIPTION = "What denotes stores, where it goes and how to remove it.";

export async function generateMetadata(): Promise<Metadata> {
  if (!(await getPublishedPrivacy())) return { title: "Privacy" };
  return publicPageMetadata({ title: TITLE, description: DESCRIPTION, path: "/privacy", image: "/opengraph-image" });
}

const LINK =
  "underline text-indigo-700 dark:text-indigo-300 mono:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded";
const FOOTER_LINK = `inline-flex min-h-11 items-center px-2 ${LINK}`;
const H2 = "mt-8 mb-3 text-xl font-semibold";
const H3 = "mt-4 mb-2 font-semibold";

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** Every statement here describes what the code does; update it when that changes. */
export default async function PrivacyPage() {
  const owner = await getPublishedPrivacy();
  if (!owner) notFound();
  const flags = await resolvedFlags();
  const cvInProfile = canRemoveCvInProfile(flags);
  const deletion = Boolean(flags.account?.selfDeletion);

  const sections: [string, string, ReactNode][] = [
    [
      "who",
      "Who runs denotes",
      <div key="who" className="space-y-2 whitespace-pre-wrap">
        <p>denotes is run by {owner.operatorName}.</p>
        <p>Questions about your data: {owner.contactEmail}.</p>
      </div>,
    ],
    [
      "stored",
      "What is stored and why",
      <List
        key="stored"
        items={[
          "Your account, so you can sign in: your name, your email address, whether it is confirmed, and your password, stored only as a one-way hash. If you sign in with Google, your Google account id and the address of your picture.",
          "When you signed up and when you last signed in, and your email choices.",
          "What you write, so denotes can show it to you: subjects, topics, notes, tasks and the text of voice notes. denotes stores no audio recordings.",
          "Friends and sharing, so the people you choose can see what you share: friend requests, friendships, shared topics and invites. For an invited email address, denotes stores a shortened form and a one-way code instead of the address. The invite record is removed 30 days after the invite expires.",
          "Your CV, for study topics and mock interviews: the text taken from it and the file name, not the file. A copy of that text is kept with each mock interview.",
          "Mock interviews and job matches, so you can return to them: questions, answers, scores, feedback, your learning plan and your latest job match summary. The job description you paste is not stored.",
          "Daily practice answers and scores, to show your progress. If you share a report card, denotes stores its public page: your display name, role, scores, skills and any note or LinkedIn link you add. Anyone with the link can see it.",
          "Reminders and announcements, so they are not sent twice: the days a reminder was sent to you, which announcements were emailed to you and when you last read announcements.",
          "Recent AI chat questions and answers, so a conversation can continue.",
          "Usage records: how many AI requests you make each day, and the first time you sign up, upload a CV, share a report card and answer daily practice.",
          "Security records that limit repeated requests and remember connections where your password was accepted. They hold one-way codes of your email address, account id or IP address. Counters expire on their own after about an hour, remembered connections after 30 days.",
        ]}
      />,
    ],
    [
      "services",
      "Services that receive your data",
      <div key="services">
        <h3 className={H3}>AI</h3>
        <List
          items={[
            "Google Gemini, with Groq as a fallback, receives what an AI feature needs when you use it. For study topics and mock interviews: your CV text (interview questions use the full text), your role, skills, topic titles and answers. For the learning plan and tips: past roles, skills, feedback and sample questions and answers.",
            "For daily practice they receive the topic, the question, your answer and the role from your latest interview. For job match, the job description you paste. For AI chat, your question, recent messages and matching parts of your notes and topics.",
            "denotes does not add your name, email address or account id to these requests, but a CV usually contains them.",
            "When AI processing of voice notes is switched on, OpenAI receives the text of the voice note.",
          ]}
        />
        <h3 className={H3}>Speech</h3>
        <List
          items={[
            "Speaking an answer or a voice note uses your browser's own speech recognition. Some browsers send the audio to the browser's maker. denotes receives only text.",
            "The interviewer voice runs in your browser. Its files are downloaded from Hugging Face and jsDelivr, which see your IP address and browser details, but none of your text.",
          ]}
        />
        <h3 className={H3}>Email</h3>
        <List
          items={[
            "Resend, or Gmail where Resend is not set up, receives your email address and each message: account emails such as verification and password reset, invites, sharing and task notices, reminders and announcements. Messages can include names, topic titles and task text.",
          ]}
        />
        <h3 className={H3}>Hosting and analytics</h3>
        <List
          items={[
            "Vercel hosts denotes, so every request passes through it. Its logs hold account ids, record ids, error details and counts.",
            "Vercel Web Analytics runs on every page. It receives the page address without the codes in emailed and invite links, the site you came from, your approximate location, your browser and your device. denotes sends it no account id.",
            "When the extra data service is switched on, some requests also go to Amazon Web Services, which uses the same database. Its request logs hold your account id.",
          ]}
        />
        <h3 className={H3}>Database and search</h3>
        <List
          items={[
            "A MongoDB database holds the data listed under What is stored and why.",
            "When search is set up on this site, Upstash stores the text of your notes and topic descriptions, with their titles, and receives your AI chat questions.",
          ]}
        />
        <h3 className={H3}>Sign-in</h3>
        <List
          items={[
            "If you use Sign in with Google, Google learns that you sign in to denotes and gives denotes your name, email address, picture address and account id.",
          ]}
        />
      </div>,
    ],
    [
      "cookies",
      "Cookies and browser storage",
      <List
        key="cookies"
        items={[
          "A sign-in cookie keeps you signed in for up to 30 days after you last use it. It holds your account id, name, email address, picture address and sign-in method, encrypted.",
          "Other cookies protect sign-in and remember where to return to. One keeps an invite during Google sign-in, for up to one hour.",
          "Your browser's storage keeps your theme, how you view topics and a random id for AI chat.",
          "The interviewer voice files stay in your browser's cache.",
        ]}
      />,
    ],
    [
      "admins",
      "What admins can see",
      <List
        key="admins"
        items={[
          "Admins can see your name, email address, sign-in method, whether your address is confirmed, when you joined and last signed in, whether you are an admin, and how many topics, notes and tasks you have.",
          "Admin pages do not show what you wrote. Whoever runs the database can read what is stored in it.",
        ]}
      />,
    ],
    [
      "cv",
      "Your CV",
      <p key="cv">
        denotes stores the text taken from your CV and the file name, not the file. Each mock interview also keeps a copy
        of that text. The text is sent to AI services to make study topics and to write interview questions and feedback.
      </p>,
    ],
    [
      "retention",
      "How long CVs are kept",
      <div key="retention" className="space-y-2">
        <p className="whitespace-pre-wrap">CV retention period, as stated by {owner.operatorName}:</p>
        <p className="whitespace-pre-wrap">{owner.cvRetention}</p>
        <p>denotes does not delete CVs automatically. Your CV and its copies stay until they are removed.</p>
      </div>,
    ],
    [
      "download",
      "Download your data",
      <p key="download">
        Sign in, open Profile and choose Download all my data (.zip). It holds what you have written and your results, not
        every record listed on this page.
      </p>,
    ],
    [
      "remove",
      "Remove your CV or delete your account",
      <div key="remove" className="space-y-2">
        <p>
          {cvInProfile
            ? "To remove your CV: in Profile, choose Delete CV, which shows while a CV is saved. Tick Also remove my CV text from past mock interviews to clear those copies too. Scores, answers and feedback stay."
            : `To ask for your CV to be removed, write to ${owner.contactEmail}.`}
        </p>
        <p>
          {deletion
            ? "To delete your account: in Profile, under Delete account, choose Delete my account. Your content is deleted, including tasks you assigned to others. It cannot be undone. A few records without your name, address or content are kept. Copies in providers' backups and logs, and emails already sent, are not removed at once."
            : `To ask about deleting your account, write to ${owner.contactEmail}.`}
        </p>
      </div>,
    ],
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-gray-900 mono:bg-white text-gray-800 dark:text-gray-200 mono:text-black">
      <div className="mx-auto max-w-2xl px-4 py-10 text-base leading-relaxed break-words">
        <Link href="/" aria-label="denotes home" className="inline-flex min-h-11 items-center">
          <Logo size={28} showWordmark wordmarkClassName="text-lg font-bold" />
        </Link>
        <main>
          <h1 className="mt-6 text-3xl font-bold">Privacy</h1>
          <p className="mt-3">This page says what denotes stores, where it goes and how to remove it.</p>
          <nav aria-label="On this page" className="mt-6">
            <p className="font-semibold">On this page:</p>
            <ul>
              {sections.map(([id, title]) => (
                <li key={id}>
                  <a href={`#${id}`} className={`inline-flex min-h-11 items-center ${LINK}`}>
                    {title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {sections.map(([id, title, body]) => (
            <section key={id} aria-labelledby={id}>
              <h2 id={id} className={H2}>
                {title}
              </h2>
              {body}
            </section>
          ))}
        </main>
        <footer className="mt-10 border-t border-gray-300 dark:border-gray-700 mono:border-black pt-3">
          <nav aria-label="Footer" className="flex flex-wrap gap-2">
            <Link href="/" className={FOOTER_LINK}>
              Home
            </Link>
            <Link href="/login" className={FOOTER_LINK}>
              Sign in
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}

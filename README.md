# AI Resume Analyzer and Smart Job Recommendation System

![AI Resume Analyzer](project/public/hero-ai.jpg)

## Introduction

**AI Resume Analyzer and Smart Job Recommendation System** is a Final Year Project (FYP-2) developed for students and fresh graduates. Many students prepare resumes without knowing whether their resume matches the job they are applying for, which skills are missing, or whether the resume will pass an Applicant Tracking System (ATS). This system solves these problems by automatically reading a resume in PDF, DOCX or TXT format, extracting skills and sections using semantic matching, detecting errors and weaknesses, and giving a student-first score with clear, line-by-line improvement suggestions.

The system also recommends suitable jobs by matching the extracted skills with job listings and ranking them by a matching score. Users can subscribe to job alerts and receive notifications when a matching job is added. An AI Assistant answers questions related to the user's CV, jobs and interviews in English and Roman Urdu. A Chrome browser extension analyzes jobs visible on any job website and suggests the best job for the user's CV.

- **Student:** Muhammad Waleed (S23BINFT1M01100)
- **Session:** Spring 2023 – 2027
- **Supervisor:** Prof. Dr. Dost Muhammad Khan
- **Department:** Information Technology, Faculty of Computing
- **University:** The Islamia University of Bahawalpur, Pakistan
- **Official Project Repository:** https://github.com/m-Waleed-web/AI-Resume-Analyzer-and-Smart-Job-Recommendation-System

## Repository Structure

```
├── README.md                  <- Project introduction (this file)
├── docs/                      <- Documentation
│   ├── AI-Resume-Analyzer-FYP2-Report.docx   (editable report)
│   ├── AI-Resume-Analyzer-FYP2-Report.pdf    (report for submission)
│   └── AI-Resume-Analyzer-Documentation.pdf
└── project/                   <- Complete project source code
    ├── index.js               <- Node.js backend (Express)
    ├── package.json
    ├── public/                <- HTML, CSS, JavaScript frontend
    │   ├── index.html         <- Home
    │   ├── about.html         <- About
    │   ├── assistant.html     <- AI Assistant (English / Roman Urdu)
    │   ├── checker.html       <- CV Check
    │   ├── extension.html     <- Extension download + install guide
    │   └── login.html         <- Login / Sign Up
    ├── data/                  <- All data in JSON files
    │   ├── skills.json
    │   ├── jobs.json
    │   ├── knowledge.json
    │   ├── coursework.json
    │   └── markets.json
    └── extension/             <- Chrome extension (Manifest V3 side panel)
        ├── manifest.json
        ├── background.js
        ├── sidepanel.html
        ├── sidepanel.js
        └── engine.js
```

## Technologies Used

| Area | Technology |
|---|---|
| Frontend | HTML5, CSS3, JavaScript (Vanilla) |
| Backend | Node.js (`index.js`) with Express |
| Database | JSON data files (`data/` folder) |
| Resume Parsing | pdf-parse (PDF), mammoth (DOCX), multer (uploads) |
| AI / NLP | Semantic skill taxonomy (JSON), fuzzy matching, optional Groq LLM |
| Browser Extension | Chrome Manifest V3, Side Panel API |

## Main Features

1. **CV Check** — Upload a CV (PDF/DOCX/TXT), paste a job description, and get a live student-first score, semantic skill match, line-by-line suggestions, ATS check with 6-second recruiter heatmap, a two-week gap roadmap, and interview questions.
2. **Smart Job Recommendation** — Jobs are ranked by match percentage with matched and missing skills.
3. **Job Alerts** — Subscribe with email and skills; get notified when a matching job is added.
4. **AI Assistant** — ChatGPT-style assistant with CV upload; answers CV, job and interview questions in English and Roman Urdu. Trained with a career knowledge base of 29 roles.
5. **Chrome Extension** — Upload your CV once in the side panel, open any job website, click **Analyze This Screen — Best Job For Me**, and the extension suggests the best job with a match score. It works standalone, without any server.
6. **User Accounts** — Registration and login with validation and hashed passwords.

## How to Run

```bash
cd project
npm install
npm start
```

Then open **http://localhost:3000** in your browser.

Optional: put `GROQ_API_KEY=...` in a `.env` file inside `project/` for AI Assistant answers. Without a key, the built-in trained local engine answers.

## How to Install the Chrome Extension

1. Download the extension from the website's Extension page (or use the `project/extension/` folder).
2. Unzip it if needed.
3. Open Chrome and go to `chrome://extensions`.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and select the `extension` folder.
6. Pin the extension and click its icon — the side panel opens.
7. Upload your CV once, open any job page, and click **Analyze This Screen — Best Job For Me**.

## Documentation

- **FYP-2 Report (DOCX):** `docs/AI-Resume-Analyzer-FYP2-Report.docx` — editable
- **FYP-2 Report (PDF):** `docs/AI-Resume-Analyzer-FYP2-Report.pdf` — for submission
- **Project Documentation (PDF):** `docs/AI-Resume-Analyzer-Documentation.pdf`

## Limitations

- Scanned or image-based PDFs cannot be parsed; a text-based PDF, DOCX or TXT is required.
- Job listings are stored in the system; live external job APIs are a future improvement.
- Job alerts are in-system notifications; email sending requires SMTP configuration.

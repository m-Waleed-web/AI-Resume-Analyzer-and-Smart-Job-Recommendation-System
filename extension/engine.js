// Built-in API inside the extension — no website server needed.
const SKILLS = {"AWS": ["aws", "amazon web services", "s3", "ec2"], "Agile/Scrum": ["agile", "scrum", "sprint", "kanban", "jira"], "C++": ["c++", "cpp"], "CI/CD": ["ci/cd", "github actions", "jenkins", "continuous integration"], "Cloud": ["cloud", "azure", "gcp", "deployment", "deployed", "vercel", "render"], "Communication": ["communication", "presentation", "presented", "public speaking", "technical writing", "documentation"], "Cybersecurity": ["cybersecurity", "encryption", "authentication", "jwt", "oauth"], "Data Analysis": ["data analysis", "pandas", "numpy", "data visualization", "matplotlib", "power bi", "tableau"], "Data Structures & Algorithms": ["data structures", "algorithms", "dsa", "leetcode", "big o"], "Docker": ["docker", "container"], "Excel": ["excel", "spreadsheet", "pivot"], "Git/GitHub": ["git", "github", "version control", "pull request"], "HTML/CSS": ["html", "css", "responsive design", "flexbox", "css grid"], "Java": ["java"], "JavaScript": ["javascript", "es6", "vanilla js"], "Leadership": ["leadership", "led a team", "team lead", "president", "organized", "coordinated", "mentored"], "Machine Learning": ["machine learning", "ml model", "scikit", "tensorflow", "pytorch", "classification model"], "Mobile Development": ["android", "kotlin", "flutter", "react native", "ios", "swift", "mobile app"], "Networking": ["computer networks", "networking", "tcp/ip", "dns"], "NoSQL": ["mongodb", "firebase", "firestore", "redis", "nosql"], "Node.js": ["node.js", "nodejs", "express"], "OOP": ["object oriented", "object-oriented", "oop", "inheritance", "polymorphism"], "Operating Systems": ["operating systems", "linux", "bash", "shell scripting", "multithreading"], "Problem Solving": ["problem solving", "debugging", "troubleshooting", "optimized"], "Python": ["python"], "REST APIs": ["rest api", "rest apis", "restful", "api integration", "fetch api", "axios", "endpoint"], "React": ["react", "react.js", "reactjs"], "SQL": ["sql", "mysql", "postgresql", "postgres", "sqlite"], "SQL data modeling": ["database project", "database design", "er diagram", "erd", "normalization", "relational database", "schema design", "data modeling"], "Statistics": ["statistics", "statistical", "probability", "hypothesis testing"], "Testing": ["unit test", "jest", "pytest", "junit", "testing", "test cases"], "TypeScript": ["typescript"], "UI/UX": ["ui/ux", "figma", "user interface", "wireframe", "prototype", "usability"]};
const BUILTIN_JOBS = [{"company": "TechNova", "description": "Build responsive web pages with HTML, CSS, JavaScript and React. Work with REST APIs and Git.", "id": "job1", "location": "Remote", "skills": ["JavaScript", "HTML/CSS", "React", "Git/GitHub", "REST APIs"], "title": "Frontend Developer Intern", "type": "Internship"}, {"company": "SoftSystems", "description": "Build web apps with Node.js backend, SQL database and REST APIs.", "id": "job2", "location": "Lahore", "skills": ["JavaScript", "Node.js", "SQL", "REST APIs", "Git/GitHub"], "title": "Full-Stack Developer (Junior)", "type": "Full-time"}, {"company": "DataWorks", "description": "Python backend APIs, SQL databases and Docker deployment.", "id": "job3", "location": "Karachi", "skills": ["Python", "SQL", "REST APIs", "Docker"], "title": "Backend Developer Intern", "type": "Internship"}, {"company": "InsightLab", "description": "Analyze data with Python, Excel and SQL. Make reports and charts.", "id": "job4", "location": "Islamabad", "skills": ["Python", "Data Analysis", "Statistics", "Excel", "SQL"], "title": "Data Analyst (Junior)", "type": "Full-time"}, {"company": "AILabs", "description": "Train ML models, clean data and test accuracy with Python.", "id": "job5", "location": "Remote", "skills": ["Python", "Machine Learning", "Statistics", "Data Analysis"], "title": "Machine Learning Intern", "type": "Internship"}, {"company": "BankSoft", "description": "Java applications with OOP design, SQL and unit testing.", "id": "job6", "location": "Lahore", "skills": ["Java", "OOP", "SQL", "Testing"], "title": "Java Developer (Junior)", "type": "Full-time"}, {"company": "AppStudio", "description": "Build mobile apps, connect REST APIs, design simple screens.", "id": "job7", "location": "Remote", "skills": ["Mobile Development", "JavaScript", "REST APIs", "UI/UX"], "title": "Mobile App Developer Intern", "type": "Internship"}, {"company": "DesignHub", "description": "Design web screens in Figma, make prototypes, work with developers.", "id": "job8", "location": "Karachi", "skills": ["UI/UX", "HTML/CSS", "Communication"], "title": "UI/UX Designer (Junior)", "type": "Full-time"}, {"company": "QualitySoft", "description": "Test software, write test cases, report bugs, work in Agile team.", "id": "job9", "location": "Islamabad", "skills": ["Testing", "Problem Solving", "Communication", "Agile/Scrum"], "title": "QA / Software Tester", "type": "Full-time"}, {"company": "CloudNine", "description": "Deploy apps on cloud, Docker containers, CI/CD pipelines, Linux.", "id": "job10", "location": "Remote", "skills": ["Cloud", "Docker", "CI/CD", "Operating Systems", "Networking"], "title": "Cloud / DevOps Intern", "type": "Internship"}, {"company": "SecureNet", "description": "Security testing, network monitoring, Linux and Python scripts.", "id": "job11", "location": "Lahore", "skills": ["Cybersecurity", "Networking", "Operating Systems", "Python"], "title": "Cybersecurity Intern", "type": "Internship"}, {"company": "WebCraft", "description": "Build and maintain websites with HTML, CSS, JavaScript and MySQL.", "id": "job12", "location": "Bahawalpur", "skills": ["HTML/CSS", "JavaScript", "SQL", "Communication"], "title": "WordPress / Web Developer", "type": "Full-time"}];


// common variants
if (SKILLS['HTML/CSS']) SKILLS['HTML/CSS'].push('html5', 'css3', 'html', 'css');
if (SKILLS['JavaScript']) SKILLS['JavaScript'].push('javascript', 'js', 'ecmascript');
if (SKILLS['React']) SKILLS['React'].push('reactjs', 'react.js');
if (SKILLS['Node.js']) SKILLS['Node.js'].push('nodejs', 'node');
if (SKILLS['Git/GitHub']) SKILLS['Git/GitHub'].push('github', 'git');

// Similar-word matching: "javascrpt", "pythn", "reactjs" still count.
function similar(a, b) {
  if (Math.abs(a.length - b.length) > 2) return false;
  let diff = 0, i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; }
    else { diff++; if (diff > 2) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  }
  return diff + (a.length - i) + (b.length - j) <= 2;
}
function extractSkills(text) {
  const t = ' ' + String(text || '').toLowerCase() + ' ';
  const squash = t.replace(/[^a-z0-9+#]/g, '');
  const found = [];
  for (const [skill, aliases] of Object.entries(SKILLS)) {
    const names = [skill.toLowerCase(), ...aliases];
    const hit = names.some((a) => {
      const alias = a.toLowerCase();
      if (alias.length <= 4) {
        const re = new RegExp('(^|[^a-z0-9+#])' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9+#]|$)');
        if (re.test(t)) return true;
      } else if (t.includes(alias)) return true;
      // PDF text often breaks words: "J a v a S c r i p t" or "JavaScriptReact"
      const aliasSquash = alias.replace(/[^a-z0-9+#]/g, '');
      return aliasSquash.length >= 5 && squash.includes(aliasSquash);
    });
    if (hit) { found.push(skill); continue; }
    const words = t.split(/[^a-z0-9+#.]+/).filter((w) => w.length >= 4);
    const fuzzyHit = names.some((a) => {
      const alias = a.toLowerCase().replace(/[^a-z0-9+#]/g, '');
      return alias.length >= 5 && words.some((w) => similar(w.replace(/[^a-z0-9+#]/g, ''), alias));
    });
    if (fuzzyHit) found.push(skill);
  }
  return found;
}

// If a job card only shows a title, infer its skills from the role name.
const ROLE_SKILLS = [
  [/front.?end|react|ui developer/i, ['JavaScript', 'HTML/CSS', 'React', 'Git/GitHub']],
  [/back.?end|node|api developer/i, ['Node.js', 'SQL', 'REST APIs', 'Git/GitHub']],
  [/full.?stack/i, ['JavaScript', 'Node.js', 'React', 'SQL', 'REST APIs']],
  [/wordpress/i, ['HTML/CSS', 'JavaScript', 'SQL']],
  [/accountant|accounts|finance/i, ['Excel', 'Data Analysis', 'Statistics']],
  [/data analyst|business analyst/i, ['Excel', 'SQL', 'Data Analysis', 'Statistics']],
  [/data scientist|machine learning|ml engineer|ai engineer/i, ['Python', 'Machine Learning', 'Statistics', 'Data Analysis']],
  [/graphic designer/i, ['UI/UX', 'Communication']],
  [/ui\/?ux|product designer/i, ['UI/UX', 'HTML/CSS']],
  [/qa|quality assurance|tester/i, ['Testing', 'Problem Solving']],
  [/devops|cloud engineer/i, ['Cloud', 'Docker', 'CI/CD']],
  [/mobile|flutter|android|ios developer/i, ['Mobile Development', 'REST APIs']],
  [/digital marketing|seo|social media/i, ['Communication', 'Data Analysis']],
  [/teacher|lecturer|tutor/i, ['Communication', 'Leadership']],
  [/hr |human resource|recruiter/i, ['Communication', 'Leadership', 'Excel']],
  [/sales/i, ['Communication', 'Leadership']],
  [/data entry/i, ['Excel', 'Communication']],
  [/customer support|call center/i, ['Communication', 'Problem Solving']],
  [/developer|programmer|software engineer/i, ['JavaScript', 'Problem Solving', 'Git/GitHub']],
];

function rankJobs(cvText, jobs) {
  const have = extractSkills(cvText);
  const ranked = jobs.map((job) => {
    let needed = job.skills && job.skills.length
      ? job.skills
      : extractSkills(job.title + ' ' + (job.company || '') + ' ' + (job.text || job.description || ''));
    if (needed.length < 2) {
      for (const [pattern, roleSkills] of ROLE_SKILLS) {
        if (pattern.test(job.title || '')) { needed = [...new Set([...needed, ...roleSkills])]; break; }
      }
    }
    const matched = needed.filter((s) => have.includes(s));
    const missing = needed.filter((s) => !have.includes(s));
    return { ...job, matched, missing,
             matchScore: needed.length ? Math.round(100 * matched.length / needed.length) : 0 };
  }).sort((a, b) => b.matchScore - a.matchScore);
  const best = ranked[0];
  let suggestion = '';
  if (best) {
    if (best.matchScore >= 70)
      suggestion = `Best job for you: ${best.title} (${best.matchScore}% match). Your skills ${best.matched.join(', ')} fit this job well. Apply first to this one.`;
    else if (best.matchScore >= 40)
      suggestion = `Best job for you: ${best.title} (${best.matchScore}% match). You match ${best.matched.join(', ') || 'some skills'}; learn ${best.missing.slice(0, 3).join(', ')} to become a stronger candidate.`;
    else
      suggestion = `None of these jobs match your CV strongly yet. Closest is ${best.title} (${best.matchScore}%). Learn ${best.missing.slice(0, 3).join(', ')} and update your CV.`;
  }
  return { skills: have, jobs: ranked, best, suggestion };
}

import re


SKILL_CATEGORIES = (
    "Programming",
    "Web Development",
    "Database",
    "AI/ML",
    "Core Computer Science",
    "Soft Skills",
)


def _project_ideas(skill_name, ideas):
    return [
        {
            "title": title,
            "description": description,
            "required_skills": required_skills or [skill_name],
            "difficulty": difficulty,
        }
        for difficulty, title, description, required_skills in ideas
    ]


def _skill(skill_id, name, category, description, resources, projects):
    return {
        "id": skill_id,
        "name": name,
        "category": category,
        "description": description,
        "resources": resources,
        "projects": _project_ideas(name, projects),
    }


SKILL_CATALOG = (
    _skill(
        "python",
        "Python",
        "Programming",
        "A readable general-purpose language used for automation, web services, and data work.",
        [
            {
                "title": "The Python Tutorial",
                "provider": "Python Software Foundation",
                "type": "Official documentation",
                "url": "https://docs.python.org/3/tutorial/",
            }
        ],
        [
            ("Beginner", "Study Session Timer", "Build a command-line timer that records completed study sessions.", ["Python"]),
            ("Intermediate", "CSV Study Insights", "Read a CSV file and summarize study time by subject and week.", ["Python", "SQL"]),
            ("Advanced", "Personal Study API", "Create a tested REST API for managing study plans and progress.", ["Python", "SQL"]),
        ],
    ),
    _skill(
        "java",
        "Java",
        "Programming",
        "A strongly typed object-oriented language widely used for backend and Android development.",
        [
            {
                "title": "Learn Java",
                "provider": "dev.java",
                "type": "Official tutorials",
                "url": "https://dev.java/learn/",
            }
        ],
        [
            ("Beginner", "Console Quiz", "Create a multiple-choice quiz with score feedback.", ["Java"]),
            ("Intermediate", "Library Checkout Tracker", "Model books, members, and checkouts with Java classes.", ["Java", "SQL"]),
            ("Advanced", "Concurrent Job Scheduler", "Build a small scheduler that runs queued jobs safely across threads.", ["Java"]),
        ],
    ),
    _skill(
        "javascript",
        "JavaScript",
        "Programming",
        "The language used to add interactive behavior to web pages and build server-side applications.",
        [
            {
                "title": "Learn web development",
                "provider": "MDN Web Docs",
                "type": "Guided learning",
                "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development",
            }
        ],
        [
            ("Beginner", "Flashcard Quiz", "Build an accessible browser quiz with immediate feedback.", ["JavaScript", "HTML & CSS"]),
            ("Intermediate", "Habit Tracker", "Create a responsive tracker with filters and browser storage.", ["JavaScript", "HTML & CSS"]),
            ("Advanced", "Live Search Dashboard", "Build a component-based dashboard that consumes a public API.", ["JavaScript", "React"]),
        ],
    ),
    _skill(
        "html-css",
        "HTML & CSS",
        "Web Development",
        "Structure and style responsive, accessible web pages using the core web standards.",
        [
            {
                "title": "Learn web development",
                "provider": "MDN Web Docs",
                "type": "Guided learning",
                "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development",
            }
        ],
        [
            ("Beginner", "Accessible Profile Page", "Create a semantic profile page that works on mobile screens.", ["HTML & CSS"]),
            ("Intermediate", "Student Resource Directory", "Design a responsive, filterable directory layout.", ["HTML & CSS", "JavaScript"]),
            ("Advanced", "Design System Starter", "Build reusable page layouts and accessible form patterns.", ["HTML & CSS"]),
        ],
    ),
    _skill(
        "react",
        "React",
        "Web Development",
        "A JavaScript library for building user interfaces from reusable components.",
        [
            {
                "title": "Quick Start",
                "provider": "React",
                "type": "Official documentation",
                "url": "https://react.dev/learn",
            }
        ],
        [
            ("Beginner", "Course Checklist", "Build a component-based checklist with clear empty states.", ["React", "JavaScript"]),
            ("Intermediate", "Study Planner UI", "Create a multi-view planner with reusable forms and filters.", ["React", "JavaScript"]),
            ("Advanced", "Analytics Dashboard", "Build a data-driven dashboard with accessible charts and loading states.", ["React", "JavaScript"]),
        ],
    ),
    _skill(
        "sql",
        "SQL",
        "Database",
        "Query and manage relational data using filtering, joins, aggregation, and transactions.",
        [
            {
                "title": "PostgreSQL Tutorial",
                "provider": "PostgreSQL Global Development Group",
                "type": "Official documentation",
                "url": "https://www.postgresql.org/docs/current/tutorial.html",
            }
        ],
        [
            ("Beginner", "Personal Reading Log", "Design tables and query books by author and reading status.", ["SQL"]),
            ("Intermediate", "Course Progress Reports", "Use joins and aggregates to summarize student progress.", ["SQL"]),
            ("Advanced", "Placement Analytics Schema", "Design normalized tables and reporting queries for practice results.", ["SQL"]),
        ],
    ),
    _skill(
        "machine-learning",
        "Machine Learning",
        "AI/ML",
        "Methods that let software learn patterns from data and make evaluated predictions.",
        [
            {
                "title": "Machine Learning Crash Course",
                "provider": "Google",
                "type": "Interactive course",
                "url": "https://developers.google.com/machine-learning/crash-course",
            },
            {
                "title": "Getting Started",
                "provider": "scikit-learn",
                "type": "Official documentation",
                "url": "https://scikit-learn.org/stable/getting_started.html",
            },
        ],
        [
            ("Beginner", "Study Topic Classifier", "Train and evaluate a simple model on a small, clearly labeled dataset.", ["Machine Learning", "Python"]),
            ("Intermediate", "Recommendation Prototype", "Compare baseline recommendations and explain evaluation metrics.", ["Machine Learning", "Python", "Statistics"]),
            ("Advanced", "Model Evaluation Report", "Compare candidate models with cross-validation and document limitations.", ["Machine Learning", "Python", "Statistics"]),
        ],
    ),
    _skill(
        "statistics",
        "Statistics",
        "AI/ML",
        "Use descriptive statistics, probability, and sampling to reason carefully about data.",
        [
            {
                "title": "Machine Learning Crash Course",
                "provider": "Google",
                "type": "Interactive course",
                "url": "https://developers.google.com/machine-learning/crash-course",
            }
        ],
        [
            ("Beginner", "Class Survey Summary", "Summarize a small anonymous survey with charts and descriptive measures.", ["Statistics"]),
            ("Intermediate", "A/B Test Walkthrough", "Analyze a fictional experiment and explain uncertainty in its results.", ["Statistics", "Python"]),
            ("Advanced", "Sampling Bias Review", "Compare sampling approaches and report how bias changes conclusions.", ["Statistics", "Python"]),
        ],
    ),
    _skill(
        "data-structures-algorithms",
        "Data Structures & Algorithms",
        "Core Computer Science",
        "Choose data structures and algorithms that solve problems correctly and efficiently.",
        [
            {
                "title": "Introduction to Algorithms",
                "provider": "MIT OpenCourseWare",
                "type": "University course",
                "url": "https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-fall-2011/",
            }
        ],
        [
            ("Beginner", "Algorithm Visual Notes", "Document and trace search and sorting algorithms on small examples.", ["Data Structures & Algorithms"]),
            ("Intermediate", "Campus Route Finder", "Model locations as a graph and compare path-finding approaches.", ["Data Structures & Algorithms", "JavaScript"]),
            ("Advanced", "Practice Problem Analyzer", "Compare runtime and memory trade-offs across several solutions.", ["Data Structures & Algorithms", "Python"]),
        ],
    ),
    _skill(
        "operating-systems",
        "Operating Systems",
        "Core Computer Science",
        "Understand processes, memory, files, concurrency, and the interfaces between software and hardware.",
        [
            {
                "title": "Operating System Engineering",
                "provider": "MIT OpenCourseWare",
                "type": "University course",
                "url": "https://ocw.mit.edu/courses/6-828-operating-system-engineering-fall-2012/",
            }
        ],
        [
            ("Beginner", "Process State Guide", "Create a visual guide to process states and context switching.", ["Operating Systems"]),
            ("Intermediate", "Shell Command Journal", "Build a small command-line tool that organizes and searches notes.", ["Operating Systems", "Python"]),
            ("Advanced", "Concurrency Demonstrator", "Compare safe and unsafe access to shared counters with tests.", ["Operating Systems", "Java"]),
        ],
    ),
    _skill(
        "networking",
        "Networking",
        "Core Computer Science",
        "Learn how clients, servers, protocols, and networks exchange information.",
        [
            {
                "title": "HTTP",
                "provider": "MDN Web Docs",
                "type": "Technical guide",
                "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP",
            }
        ],
        [
            ("Beginner", "Request Lifecycle Diagram", "Diagram the steps from entering a URL to receiving a page.", ["Networking"]),
            ("Intermediate", "HTTP Status Explorer", "Create a reference page explaining common HTTP methods and status codes.", ["Networking", "JavaScript"]),
            ("Advanced", "API Reliability Review", "Measure a sample API's response patterns and document failure handling.", ["Networking", "Python"]),
        ],
    ),
    _skill(
        "communication",
        "Communication",
        "Soft Skills",
        "Explain technical ideas clearly, listen actively, and adapt communication to an audience.",
        [
            {
                "title": "Technical Writing One",
                "provider": "Google",
                "type": "Self-paced course",
                "url": "https://developers.google.com/tech-writing/one",
            }
        ],
        [
            ("Beginner", "One-Page Project Brief", "Explain a project goal, audience, and expected outcome in plain language.", ["Communication"]),
            ("Intermediate", "Technical Demo Script", "Prepare a concise demo and explain design choices to a non-specialist.", ["Communication", "JavaScript"]),
            ("Advanced", "Peer Design Review", "Write a balanced review that supports decisions with evidence and trade-offs.", ["Communication", "Data Structures & Algorithms"]),
        ],
    ),
)


CAREER_DOMAINS = (
    {
        "name": "Web Development",
        "keywords": ("web developer", "web development", "frontend developer", "front end developer", "full stack developer"),
        "skills": ("HTML & CSS", "JavaScript", "React", "SQL", "Communication"),
    },
    {
        "name": "Software Development",
        "keywords": ("software engineer", "software developer", "software development", "backend developer", "backend engineer"),
        "skills": ("Python", "Java", "JavaScript", "SQL", "Data Structures & Algorithms", "Operating Systems", "Communication"),
    },
    {
        "name": "Data Science",
        "keywords": ("data scientist", "data science", "data analyst"),
        "skills": ("Python", "SQL", "Machine Learning", "Statistics", "Communication"),
    },
    {
        "name": "AI/ML Engineering",
        "keywords": ("ai ml engineer", "artificial intelligence", "machine learning engineer", "ml engineer"),
        "skills": ("Python", "Machine Learning", "Statistics", "Data Structures & Algorithms", "Operating Systems"),
    },
    {
        "name": "Database Administration",
        "keywords": ("database administrator", "database administration", "database engineer"),
        "skills": ("SQL", "Operating Systems", "Networking", "Communication"),
    },
    {
        "name": "Cybersecurity",
        "keywords": ("cybersecurity", "security analyst", "information security"),
        "skills": ("Python", "SQL", "Operating Systems", "Networking", "Communication"),
    },
    {
        "name": "Product Management",
        "keywords": ("product manager", "product management"),
        "skills": ("Communication", "SQL", "JavaScript", "Statistics"),
    },
)


def _normalize(value):
    if not isinstance(value, str):
        return ""
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def analyze_skill_gaps(career_goal, tracked_skills):
    tracked = [
        skill.strip()
        for skill in tracked_skills
        if isinstance(skill, str) and skill.strip()
    ]
    tracked_by_normalized_name = {_normalize(skill) for skill in tracked}
    base = {
        "career_goal": career_goal.strip() if isinstance(career_goal, str) and career_goal.strip() else None,
        "tracked_skills": tracked,
        "expected_skills": [],
        "tracked_expected_skills": [],
        "skills_to_develop": [],
    }

    if not base["career_goal"]:
        return {
            **base,
            "status": "missing_goal",
            "domain": None,
            "message": "Add a career goal to your profile to see a tailored skill gap analysis.",
        }

    normalized_goal = f" {_normalize(base['career_goal'])} "
    domain = next(
        (
            candidate
            for candidate in CAREER_DOMAINS
            if any(f" {_normalize(keyword)} " in normalized_goal for keyword in candidate["keywords"])
        ),
        None,
    )
    if not domain:
        return {
            **base,
            "status": "unknown_goal",
            "domain": None,
            "message": "There is no curated skill map for this career goal yet. Your tracked skills are still shown.",
        }

    expected = list(domain["skills"])
    tracked_expected = [skill for skill in expected if _normalize(skill) in tracked_by_normalized_name]
    return {
        **base,
        "status": "matched",
        "domain": domain["name"],
        "expected_skills": expected,
        "tracked_expected_skills": tracked_expected,
        "skills_to_develop": [skill for skill in expected if skill not in tracked_expected],
        "message": f"Common skills for {domain['name']}; this is a learning guide, not a hiring checklist.",
    }

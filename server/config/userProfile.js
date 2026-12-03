// Customizable candidate profile used by the AI email writer and resume selector.
// Edit this file locally with your own details and place matching PDFs inside /resumes.
export const USER_PROFILE = {
  name: "Your Name",
  email: "you@example.com",
  phone: "+91-0000000000",
  linkedin: "linkedin.com/in/your-handle",
  github: "github.com/your-username",
  university: "Your University",
  degree: "B.E. / B.Tech in Robotics & AI",
  minor: "Computer Science Engineering",
  year: "3rd Year",
  cgpa: 8.0,
  graduation: "June 2028",
  location: "India",
  keyExperience: [
    "Robotics & Embedded Systems project — ROS 2 / Jetson perception & control pipeline",
    "Machine Learning / Predictive Maintenance project — sensor telemetry & anomaly detection",
    "C++ Systems & Algorithms project — real-time routing / optimization engine"
  ],
  ncc: "",
  workshops: [
    "Robotics & Autonomous Systems Workshop"
  ],
  skills: {
    cad: ["SolidWorks", "CREO Parametric", "Eagle CAD"],
    hardware: ["NVIDIA Jetson", "ESP32", "Sensors & Actuators"],
    programming: ["C++", "Python", "C", "JavaScript", "TypeScript"],
    ml_data: ["PyTorch", "TensorRT", "scikit-learn", "Pandas", "NumPy"],
    web: ["React", "Node.js", "Express", "SQLite"],
    tools: ["Git", "ROS 2", "Linux", "Docker"]
  },
  resumes: {
    robotics_embedded: {
      label: "Resume 1 — Robotics & Embedded Systems",
      filename: "Resume_Robotics_Embedded.pdf",
      bestFor: ["robotics startups", "embedded systems", "automation", "hardware companies"]
    },
    ai_software: {
      label: "Resume 2 — AI / Data Science / Software",
      filename: "Resume_AI_Software.pdf",
      bestFor: ["AI startups", "data science roles", "software companies", "ML internships"]
    },
    defence: {
      label: "Resume 3 — Aerospace & Defence",
      filename: "Resume_Aerospace_Defence.pdf",
      bestFor: ["aerospace", "UAV/drones", "defence R&D"]
    }
  }
};

// Deterministic resume selection logic by company domain
export function selectResume(category) {
  switch (category) {
    case 'defence':
    case 'aerospace':
      return {
        key: 'defence',
        ...USER_PROFILE.resumes.defence,
        reason: 'Aerospace / Defence domain — selecting tailored domain resume'
      };
    case 'drone':
    case 'robotics':
      return {
        key: 'robotics_embedded',
        ...USER_PROFILE.resumes.robotics_embedded,
        reason: 'Robotics / UAV domain — selecting Robotics & Embedded resume'
      };
    case 'ai_software':
      return {
        key: 'ai_software',
        ...USER_PROFILE.resumes.ai_software,
        reason: 'AI / Software domain — selecting AI & Software resume'
      };
    default:
      return {
        key: 'robotics_embedded',
        ...USER_PROFILE.resumes.robotics_embedded,
        reason: 'Default — selecting Robotics & Embedded resume'
      };
  }
}

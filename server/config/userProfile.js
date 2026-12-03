import db from '../db/database.js';

// Customizable candidate profile template (editable live in the Settings UI and persisted in SQLite).
export const DEFAULT_USER_PROFILE = {
  name: "Your Name",
  email: "you@example.com",
  phone: "+91-0000000000",
  linkedin: "linkedin.com/in/your-handle",
  github: "github.com/your-username",
  portfolio: "your-username.github.io",
  university: "Your University",
  degree: "B.E. / B.Tech in Robotics & Artificial Intelligence",
  minor: "Computer Science Engineering",
  year: "3rd Year",
  cgpa: 8.0,
  graduation: "June 2028",
  location: "India",
  headline: "Robotics, Edge AI & Embedded Systems Engineer (C++17, ROS 2, NVIDIA Jetson, TensorRT)",
  keyExperience: [
    "Edge AI & UAV Perception Pipeline — built FP16 TensorRT object-tracking pipelines on NVIDIA Jetson hardware with SIMD preprocessing optimization, 8-state SORT Kalman tracking, and MAVLink control",
    "ROS 2 Manipulation & Autonomy — implemented real-time hand-pose teleoperation, iterative inverse kinematics, adaptive filtering, and pick-and-place FSMs in ROS 2",
    "Predictive Maintenance & Telemetry ML — built condition-aware ML anomaly detection and RUL forecasting pipelines across high-frequency sensor datasets with automated pytest verification",
    "C++17 Systems & Routing Engine — implemented temporal multi-agent routing with analytic geometric NFZ clipping and mid-route energy optimization",
    "Embedded Hardware & Mechanical Design — designed and FEA-validated robotic assemblies in SolidWorks/CREO and fabricated custom microcontroller PCBs in Eagle CAD"
  ],
  ncc: "",
  leadership: "Technical Society Core Member / Student Representative",
  workshops: [
    "Robotics & ROS 2 Systems Workshop",
    "Autonomous Systems & UAV Bootcamp"
  ],
  skills: {
    robotics_embedded: ["ROS 2", "NVIDIA Jetson", "TensorRT", "MAVLink", "Kalman Filtering", "ESP32"],
    programming: ["C++17", "Python", "C", "TypeScript", "JavaScript", "SQL"],
    ml_data: ["YOLOv8", "PyTorch", "scikit-learn", "Pandas", "NumPy"],
    cad_hardware: ["SolidWorks (FEA)", "CREO Parametric", "Eagle CAD (PCB)"],
    web_systems: ["React", "Node.js", "Express", "SQLite", "Linux", "Git", "Docker"]
  },
  targetKeywords: [
    "intern", "internship", "robotics", "embedded", "firmware", "autonomous", "autonomy",
    "perception", "computer vision", "ros", "ros2", "jetson", "drone", "uav", "c++",
    "python", "machine learning", "ai", "controls", "guidance", "navigation", "slam"
  ],
  resumes: {
    robotics_embedded: {
      key: "Resume1",
      label: "Resume 1 — Robotics & Embedded Systems",
      filename: "Resume1_Robotics_Embedded.pdf",
      bestFor: ["robotics startups", "embedded systems", "automation", "hardware companies", "drone companies"]
    },
    ai_software: {
      key: "Resume2",
      label: "Resume 2 — AI / Data Science / Software",
      filename: "Resume2_AI_Software.pdf",
      bestFor: ["AI startups", "data science roles", "software companies", "ML internships"]
    },
    defence: {
      key: "Resume4",
      label: "Resume 4 — Aerospace & Defence",
      filename: "Resume4_Defence.pdf",
      bestFor: ["defence organisations", "aerospace", "autonomous systems"]
    }
  }
};

export const USER_PROFILE = DEFAULT_USER_PROFILE;

export function getUserProfile() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'user_profile_json'").get();
    if (row?.value) {
      const saved = JSON.parse(row.value);
      return {
        ...DEFAULT_USER_PROFILE,
        ...saved,
        skills: { ...DEFAULT_USER_PROFILE.skills, ...(saved.skills || {}) },
        resumes: { ...DEFAULT_USER_PROFILE.resumes, ...(saved.resumes || {}) }
      };
    }
  } catch (err) {
    console.error('Failed to parse saved user profile, falling back to default:', err.message);
  }
  return DEFAULT_USER_PROFILE;
}

export function saveUserProfile(partialProfile) {
  const current = getUserProfile();
  const merged = {
    ...current,
    ...partialProfile,
    skills: partialProfile.skills ? { ...current.skills, ...partialProfile.skills } : current.skills,
    resumes: partialProfile.resumes ? { ...current.resumes, ...partialProfile.resumes } : current.resumes
  };
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('user_profile_json', ?)").run(JSON.stringify(merged));
  return merged;
}

export function selectResume(category) {
  const profile = getUserProfile();
  switch (category) {
    case 'defence':
    case 'aerospace':
      return {
        ...profile.resumes.defence,
        categoryKey: 'defence',
        reason: 'Aerospace / defence focus — matched Aerospace & Defence resume'
      };
    case 'drone':
    case 'robotics':
      return {
        ...profile.resumes.robotics_embedded,
        categoryKey: 'robotics_embedded',
        reason: 'Robotics / UAV focus — matched Robotics & Embedded Systems resume'
      };
    case 'ai_software':
      return {
        ...profile.resumes.ai_software,
        categoryKey: 'ai_software',
        reason: 'AI / Software focus — matched AI & Software resume'
      };
    default:
      return {
        ...profile.resumes.robotics_embedded,
        categoryKey: 'robotics_embedded',
        reason: 'Default — matched Robotics & Embedded Systems resume'
      };
  }
}

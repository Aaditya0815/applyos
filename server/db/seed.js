import db from './database.js';

const SEED_COMPANIES = [
  // Indian Robotics (23)
  { name: "Addverb Technologies", category: "robotics", website: "addverb.com", description: "Warehouse & industrial mobile robotics (AMR, ASRS, fleet software)" },
  { name: "DiFACTO Robotics and Automation", category: "robotics", website: "difacto.com", description: "Industrial robotics integration, vision-guided automation, factory cells" },
  { name: "TAL Manufacturing (Tata)", category: "robotics", website: "talmanufacturing.com", description: "BRABO industrial robot arms and aerospace tooling" },
  { name: "Tata Elxsi", category: "ai_software", website: "tataelxsi.com", description: "Autonomous driving, ADAS, embedded AI, and software-defined vehicles" },
  { name: "Tata Advanced Systems", category: "defence", website: "tataadvancedsystems.com", description: "Aerospace, UAVs, radar, and defense electronics systems" },
  { name: "ABB Robotics India", category: "robotics", website: "abb.com", description: "Industrial manipulators, collaborative robots, motion control" },
  { name: "KUKA Robotics India", category: "robotics", website: "kuka.com", description: "Industrial robotic arms, mobile platforms, automation controllers" },
  { name: "GreyOrange", category: "robotics", website: "greyorange.com", description: "AI-driven fulfillment orchestration and autonomous warehouse robots" },
  { name: "Peer Robotics", category: "robotics", website: "peerrobotics.com", description: "Collaborative mobile robots that learn directly from human feedback" },
  { name: "Flux Auto", category: "robotics", website: "fluxauto.in", description: "Autonomous driving and perception stacks for commercial vehicles" },
  { name: "Botsync", category: "robotics", website: "botsync.co", description: "Heavy-duty autonomous mobile robots (AMRs) and fleet sync software" },
  { name: "Miko (Rn Chidakashi Technologies)", category: "robotics", website: "miko.ai", description: "Consumer AI companion robots with edge vision and conversational AI" },
  { name: "Invento Robotics", category: "robotics", website: "inventobot.com", description: "Autonomous humanoid service robots for enterprise and healthcare" },
  { name: "Muks Robotics", category: "robotics", website: "muksrobotics.com", description: "Humanoid and AI-powered intelligent robotics systems" },
  { name: "Novus Hi-Tech", category: "robotics", website: "novushitech.com", description: "Autonomous mobile robots and ADAS safety systems" },
  { name: "Rapyuta Robotics", category: "robotics", website: "rapyuta.ai", description: "Cloud robotics platform (rapyuta.io) and multi-robot warehouse AMRs" },
  { name: "Unbox Robotics", category: "robotics", website: "unboxrobotics.com", description: "Swarm-intelligence parcel sorting robots for logistics" },
  { name: "Genrobotics", category: "robotics", website: "genrobotics.in", description: "Bandicoot sanitation robots and industrial exoskeletons" },
  { name: "Vector Robotics", category: "robotics", website: "vectorrobotics.in", description: "Autonomous robotic systems and custom mechatronics" },
  { name: "Flexli", category: "robotics", website: "flexli.in", description: "AI vision-guided robotic bin picking and factory automation" },
  { name: "GoFloat Tech", category: "robotics", website: "gofloat.in", description: "Autonomous maritime and surface robotic vehicles" },
  { name: "Clutterbot", category: "robotics", website: "clutterbot.com", description: "Autonomous home floor-tidying robotics with embedded perception" },
  { name: "BotForge Labs", category: "robotics", website: "botforgelabs.com", description: "Custom robotics prototyping, embedded control, and perception" },

  // Indian Drones / UAV (17)
  { name: "ideaForge Technology", category: "drone", website: "ideaforgetech.com", description: "Defense and enterprise UAVs with autonomous flight and target tracking" },
  { name: "Asteria Aerospace", category: "drone", website: "asteria.co.in", description: "Full-stack UAV hardware, autopilot, and aerial intelligence platform" },
  { name: "Paras Aerospace", category: "drone", website: "parasaerospace.com", description: "Indigenous UAV platforms, gimbals, and defense drone subsystems" },
  { name: "Garuda Aerospace", category: "drone", website: "garudaaerospace.com", description: "Multi-sector UAV manufacturing and drone-as-a-service platforms" },
  { name: "General Aeronautics", category: "drone", website: "generalaeronautics.com", description: "Agri-drones, aerospace engineering, and autonomous flight systems" },
  { name: "Avian Aerospace", category: "drone", website: "avianaerospace.com", description: "UAV mapping, LiDAR aerial inspection, and autonomous flight" },
  { name: "Throttle Aerospace Systems", category: "drone", website: "throttleaerospace.com", description: "Defense and enterprise drones with autonomous navigation" },
  { name: "NewSpace Research & Technologies", category: "drone", website: "newspace.in", description: "Swarm drones, high-altitude pseudo-satellites (HAPS), and defense autonomy" },
  { name: "IoTechWorld Avigation", category: "drone", website: "iotechworld.com", description: "Agri and defense swarm drones, edge AI tracking, and flight systems" },
  { name: "Dhaksha Unmanned Systems", category: "drone", website: "dhaksha.com", description: "Defense logistics, surveillance, and agricultural unmanned aircraft" },
  { name: "Marut Dronetech", category: "drone", website: "marutdronetech.com", description: "Autonomous drones for agriculture, mapping, and public safety" },
  { name: "Raphe mPhibr", category: "drone", website: "raphemphibr.com", description: "End-to-end defense UAV R&D: composites, avionics, propulsion, autonomy" },
  { name: "Big Bang Boom Solutions", category: "drone", website: "bbbs.in", description: "Anti-drone defense systems, edge AI vision, and tactical autonomy" },
  { name: "Skye Air Mobility", category: "drone", website: "skyeair.com", description: "Autonomous BVLOS drone delivery networks and UTM software" },
  { name: "Aarav Unmanned Systems", category: "drone", website: "aaravuas.com", description: "Enterprise survey drones and geospatial analytics" },
  { name: "TSAW Drones", category: "drone", website: "tsawdrones.com", description: "BVLOS logistics drones and smart GCS telemetry platforms" },

  // Indian Aerospace (6)
  { name: "Skyroot Aerospace", category: "aerospace", website: "skyroot.in", description: "Private orbital launch vehicles (Vikram series), GNC, and avionics" },
  { name: "Bellatrix Aerospace", category: "aerospace", website: "bellatrix.aero", description: "Satellite electric propulsion systems and orbital transfer vehicles" },
  { name: "Arctus Aerospace", category: "aerospace", website: "arctusaerospace.com", description: "High-altitude autonomous aerospace vehicles and flight control" },
  { name: "Agnikul Cosmos", category: "aerospace", website: "agnikul.in", description: "3D-printed rocket engines and small-satellite orbital launch vehicles" },
  { name: "Dhruva Space", category: "aerospace", website: "dhruvaspace.com", description: "Full-stack space engineering: satellite platforms, deployers, ground stations" },
  { name: "Pixxel", category: "aerospace", website: "pixxel.space", description: "Hyperspectral earth-imaging satellite constellation and AI analytics" },

  // Indian Defence / PSU (11)
  { name: "Adani Defence & Aerospace", category: "defence", website: "adanidefence.com", description: "Unmanned aerial systems, counter-drone, and aerospace defense platforms" },
  { name: "DRDO", category: "defence", website: "drdo.gov.in", description: "National defense R&D across autonomous systems, avionics, and robotics" },
  { name: "DRDO CAIR", category: "defence", website: "drdo.gov.in", description: "Centre for Artificial Intelligence & Robotics — autonomous UGVs, AI, perception" },
  { name: "BEL (Bharat Electronics Limited)", category: "defence", website: "bel-india.in", description: "Defense electronics, radar, tactical communications, and embedded systems" },
  { name: "HAL (Hindustan Aeronautics Limited)", category: "defence", website: "hal-india.co.in", description: "Aircraft, helicopters, UAVs, avionics, and aerospace propulsion" },
  { name: "NAL (National Aerospace Laboratories)", category: "defence", website: "nal.res.in", description: "Aerospace R&D, MAVs/UAVs, flight mechanics, and composite structures" },
  { name: "Sagar Defence Engineering", category: "defence", website: "sagardefence.com", description: "Autonomous marine, underwater, and aerial defense vehicles" },
  { name: "Torus Robotics", category: "defence", website: "torusrobotics.com", description: "Unmanned ground vehicles (UGVs) and tactical defense robotics" },
  { name: "EyeROV", category: "defence", website: "eyerov.com", description: "Underwater ROVs and autonomous marine inspection robotics" },
  { name: "Zeus Numerix", category: "defence", website: "zeusnumerix.com", description: "CFD/FEA defense simulations, munitions guidance, and aerospace software" },
  { name: "AjnaLens", category: "defence", website: "ajnalens.com", description: "XR/AR spatial computing headsets for defense training and simulation" },

  // Indian / Global AI & Robotics with Verified Live Public ATS Feeds!
  { name: "CronAI", category: "ai_software", website: "cronai.in", description: "3D LiDAR perception and edge deep-learning inference for autonomous systems" },
  { name: "NVIDIA India (Robotics/AV)", category: "ai_software", website: "nvidia.com", description: "Jetson edge AI, Isaac ROS, TensorRT, and autonomous vehicle platforms" },
  { name: "Anduril Industries", category: "defence", website: "anduril.com", description: "Autonomous defense drones, Lattice AI, counter-UAS, and robotics", ats_provider: "greenhouse", ats_slug: "andurilindustries" },
  { name: "Skydio", category: "drone", website: "skydio.com", description: "Autonomous AI drones with obstacle avoidance and edge vision", ats_provider: "ashby", ats_slug: "skydio" },
  { name: "Zipline", category: "drone", website: "flyzipline.com", description: "Autonomous fixed-wing & eVTOL delivery drones at national scale", ats_provider: "greenhouse", ats_slug: "flyzipline" },
  { name: "Wing (Alphabet)", category: "drone", website: "wing.com", description: "Autonomous drone delivery, UTM airspace software, and avionics", ats_provider: "greenhouse", ats_slug: "wing" },
  { name: "Figure AI", category: "robotics", website: "figure.ai", description: "General-purpose autonomous humanoid robots and embodied AI", ats_provider: "greenhouse", ats_slug: "figureai" },
  { name: "Agility Robotics", category: "robotics", website: "agilityrobotics.com", description: "Digit bipedal robots for logistics and warehouse autonomy", ats_provider: "greenhouse", ats_slug: "agilityrobotics" },
  { name: "Nuro", category: "robotics", website: "nuro.ai", description: "Autonomous delivery robotics, perception, and motion planning", ats_provider: "greenhouse", ats_slug: "nuro" },
  { name: "Waymo", category: "robotics", website: "waymo.com", description: "Autonomous driving perception, simulation, and real-time systems", ats_provider: "greenhouse", ats_slug: "waymo" },
  { name: "Zoox", category: "robotics", website: "zoox.com", description: "Purpose-built autonomous robotaxis, embedded compute, and sensor fusion", ats_provider: "lever", ats_slug: "zoox" },
  { name: "Physical Intelligence", category: "robotics", website: "physicalintelligence.company", description: "Foundation models and generalist policies for robotic manipulation", ats_provider: "ashby", ats_slug: "physicalintelligence" },
  { name: "Saronic", category: "defence", website: "saronic.com", description: "Autonomous surface vessels (ASVs) and maritime defense autonomy", ats_provider: "ashby", ats_slug: "saronic" },
  { name: "Rocket Lab", category: "aerospace", website: "rocketlabusa.com", description: "Electron/Neutron launch vehicles, satellite avionics, and GNC", ats_provider: "greenhouse", ats_slug: "rocketlab" },
  { name: "Relativity Space", category: "aerospace", website: "relativityspace.com", description: "3D-printed orbital rockets, propulsion, and flight software", ats_provider: "greenhouse", ats_slug: "relativity" },
  { name: "Scale AI", category: "ai_software", website: "scale.com", description: "AI data infrastructure, defense AI evaluation, and ML engineering", ats_provider: "greenhouse", ats_slug: "scaleai" },
  { name: "Anthropic", category: "ai_software", website: "anthropic.com", description: "AI safety research, frontier LLMs, and distributed ML systems", ats_provider: "greenhouse", ats_slug: "anthropic" },

  // Premier Indian Robotics, Autonomy & AI Research Labs (10)
  { name: "IISc RBCCPS (Robert Bosch Centre for Cyber-Physical Systems)", category: "research_lab", website: "cps.iisc.ac.in", description: "Autonomous robotics, drone swarms, cyber-physical systems, and embedded AI research at IISc Bengaluru" },
  { name: "IIIT Hyderabad — Robotics Research Center (RRC)", category: "research_lab", website: "robotics.iiit.ac.in", description: "SLAM, multi-robot navigation, autonomous driving perception, and manipulation research" },
  { name: "IIT Delhi — Robotics & Mechatronics Lab", category: "research_lab", website: "home.iitd.ac.in", description: "Mechanism design, mobile robotics, legged locomotion, and control systems research" },
  { name: "IIT Bombay — Autonomous Ground & Aerial Robotics Labs", category: "research_lab", website: "iitb.ac.in", description: "Autonomous UAVs, ROS 2 perception, control theory, and defense robotics research" },
  { name: "IIT Kanpur — Autonomous Systems & UAV Lab", category: "research_lab", website: "iitk.ac.in", description: "Flight dynamics, autonomous drones, GNC, and vision-based navigation research" },
  { name: "IIT Madras — RBCDSAI & Robotics", category: "research_lab", website: "rbcdsai.iitm.ac.in", description: "Applied ML, reinforcement learning, industrial AI, and autonomous systems research" },
  { name: "IIT Kharagpur — Centre of Excellence in Robotics", category: "research_lab", website: "iitkgp.ac.in", description: "Autonomous mobile robots, embedded vision, and mechatronic systems" },
  { name: "IIT Ropar — Reconfigurable Robotics Lab", category: "research_lab", website: "iitrpr.ac.in", description: "Reconfigurable robots, kinematics, SERB-funded manipulator and mechanism design" },
  { name: "DRDO R&DE(E) Pune", category: "research_lab", website: "drdo.gov.in", description: "Research & Development Establishment (Engineers) — defense robotics, UGVs, and autonomous systems" },
  { name: "ISRO — Space Applications Centre (SAC)", category: "research_lab", website: "sac.gov.in", description: "Satellite payload electronics, onboard signal/image processing, and aerospace sensors" }
];

export function seedDatabase() {
  const existing = db.prepare('SELECT id, name, description, ats_provider, ats_slug FROM companies').all();
  const byName = new Map(existing.map(c => [c.name.toLowerCase(), c]));

  const insert = db.prepare(
    'INSERT INTO companies (name, category, website, description, ats_provider, ats_slug) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const backfill = db.prepare(
    'UPDATE companies SET description = COALESCE(description, ?), ats_provider = COALESCE(ats_provider, ?), ats_slug = COALESCE(ats_slug, ?) WHERE id = ?'
  );

  let inserted = 0;
  let updated = 0;

  const syncTx = db.transaction(() => {
    for (const c of SEED_COMPANIES) {
      const match = byName.get(c.name.toLowerCase());
      if (!match) {
        insert.run(c.name, c.category, c.website, c.description || null, c.ats_provider || null, c.ats_slug || null);
        inserted++;
      } else if ((!match.description && c.description) || (!match.ats_provider && c.ats_provider)) {
        backfill.run(c.description || null, c.ats_provider || null, c.ats_slug || null, match.id);
        updated++;
      }
    }
  });

  syncTx();

  // Default settings (INSERT OR IGNORE so user overrides are preserved)
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('daily_email_limit', '15');
  insertSetting.run('last_scrape', 'Never');
  insertSetting.run('apollo_credits_used', '0');
  insertSetting.run('ai_provider', 'auto');
  insertSetting.run('ai_model', '');

  if (inserted > 0 || updated > 0) {
    console.log(`Database synced: +${inserted} companies added, ${updated} enriched (total: ${existing.length + inserted}).`);
  }
}

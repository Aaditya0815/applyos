import db from './database.js';

const companies = [
  { name: "Addverb Technologies", category: "robotics", website: "addverb.com" },
  { name: "DiFACTO Robotics and Automation", category: "robotics", website: "difacto.com" },
  { name: "TAL Manufacturing (Tata)", category: "robotics", website: "talmanufacturing.com" },
  { name: "Tata Elxsi", category: "ai_software", website: "tataelxsi.com" },
  { name: "Tata Advanced Systems", category: "defence", website: "tataadvancedsystems.com" },
  { name: "ABB Robotics India", category: "robotics", website: "abb.com" },
  { name: "KUKA Robotics India", category: "robotics", website: "kuka.com" },
  { name: "GreyOrange", category: "robotics", website: "greyorange.com" },
  { name: "Peer Robotics", category: "robotics", website: "peerrobotics.com" },
  { name: "Flux Auto", category: "robotics", website: "fluxauto.in" },
  { name: "Botsync", category: "robotics", website: "botsync.co" },
  { name: "Miko (Rn Chidakashi Technologies)", category: "robotics", website: "miko.ai" },
  { name: "Invento Robotics", category: "robotics", website: "inventobot.com" },
  { name: "Muks Robotics", category: "robotics", website: "muksrobotics.com" },
  { name: "Novus Hi-Tech", category: "robotics", website: "novushitech.com" },
  { name: "Rapyuta Robotics", category: "robotics", website: "rapyuta.ai" },
  { name: "Unbox Robotics", category: "robotics", website: "unboxrobotics.com" },
  { name: "Genrobotics", category: "robotics", website: "genrobotics.in" },
  { name: "Vector Robotics", category: "robotics", website: "vectorrobotics.in" },
  { name: "Flexli", category: "robotics", website: "flexli.in" },
  { name: "GoFloat Tech", category: "robotics", website: "gofloat.in" },
  { name: "Clutterbot", category: "robotics", website: "clutterbot.com" },
  { name: "BotForge Labs", category: "robotics", website: "botforgelabs.com" },
  { name: "ideaForge Technology", category: "drone", website: "ideaforge.in" },
  { name: "Asteria Aerospace", category: "drone", website: "asteria.co.in" },
  { name: "Paras Aerospace", category: "drone", website: "parasaerospace.com" },
  { name: "Garuda Aerospace", category: "drone", website: "garudaaerospace.com" },
  { name: "General Aeronautics", category: "drone", website: "generalaeronautics.com" },
  { name: "Avian Aerospace", category: "drone", website: "avianaerospace.com" },
  { name: "Throttle Aerospace Systems", category: "drone", website: "throttleaerospace.com" },
  { name: "NewSpace Research & Technologies", category: "drone", website: "newspace.in" },
  { name: "IoTechWorld Avigation", category: "drone", website: "iotechworld.com" },
  { name: "Dhaksha Unmanned Systems", category: "drone", website: "dhaksha.com" },
  { name: "Marut Dronetech", category: "drone", website: "marutdronetech.com" },
  { name: "Raphe mPhibr", category: "drone", website: "raphemphibr.com" },
  { name: "Adani Defence & Aerospace", category: "defence", website: "adanidefence.com" },
  { name: "Big Bang Boom Solutions", category: "drone", website: "bbbs.in" },
  { name: "Skye Air Mobility", category: "drone", website: "skyeair.com" },
  { name: "Aarav Unmanned Systems", category: "drone", website: "aaravuas.com" },
  { name: "TSAW Drones", category: "drone", website: "tsawdrones.com" },
  { name: "Skyroot Aerospace", category: "aerospace", website: "skyroot.in" },
  { name: "Bellatrix Aerospace", category: "aerospace", website: "bellatrix.aero" },
  { name: "Arctus Aerospace", category: "aerospace", website: "arctusaerospace.com" },
  { name: "Agnikul Cosmos", category: "aerospace", website: "agnikul.in" },
  { name: "Dhruva Space", category: "aerospace", website: "dhruvaspace.com" },
  { name: "Pixxel", category: "aerospace", website: "pixxel.space" },
  { name: "DRDO", category: "defence", website: "drdo.gov.in" },
  { name: "DRDO CAIR", category: "defence", website: "drdo.gov.in" },
  { name: "BEL (Bharat Electronics Limited)", category: "defence", website: "bel-india.in" },
  { name: "HAL (Hindustan Aeronautics Limited)", category: "defence", website: "hal-india.co.in" },
  { name: "NAL (National Aerospace Laboratories)", category: "defence", website: "nal.res.in" },
  { name: "Sagar Defence Engineering", category: "defence", website: "sagardefence.com" },
  { name: "Torus Robotics", category: "defence", website: "torusrobotics.com" },
  { name: "EyeROV", category: "defence", website: "eyerov.com" },
  { name: "CronAI", category: "ai_software", website: "cronai.in" },
  { name: "Zeus Numerix", category: "defence", website: "zeusnumerix.com" },
  { name: "AjnaLens", category: "defence", website: "ajnalens.com" },
  { name: "NVIDIA India (Robotics/AV)", category: "ai_software", website: "nvidia.com" },
];

export function seedDatabase() {
  const existing = db.prepare('SELECT COUNT(*) as count FROM companies').get();
  
  if (existing.count > 0) {
    console.log(`Database already has ${existing.count} companies. Skipping seed.`);
    return;
  }

  const insert = db.prepare(
    'INSERT INTO companies (name, category, website) VALUES (?, ?, ?)'
  );

  const insertMany = db.transaction((companies) => {
    for (const company of companies) {
      insert.run(company.name, company.category, company.website);
    }
  });

  insertMany(companies);
  console.log(`Seeded ${companies.length} companies into the database.`);

  // Set default settings
  const insertSetting = db.prepare(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)'
  );
  insertSetting.run('daily_email_limit', '15');
  insertSetting.run('last_scrape', 'Never');
  insertSetting.run('apollo_credits_used', '0');
}

import { exec } from "child_process";
import { copy } from "fs-extra";
import { copyFile, rm, writeFile } from "fs/promises";
import process from "process";
import readline from "readline";
import zipper from "zip-local";

import { MANIFEST_CHROME, MANIFEST_FIREFOX } from "./extension-manifests.js";

const runCommand = (command, yes) =>
  new Promise((resolve, reject) => {
    exec(yes ? `echo "y" | ${command}` : command, (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });

const clearLine = () => {
  if (process.stdout.isTTY) {
    process.stdout.clearLine(0);
    process.stdout.cursorTo(0);
  }
};

const bundle = async (manifest, bundleDirectory) => {
  // Remove old bundle directory
  await rm(bundleDirectory, { recursive: true, force: true }); // requires node 14+
  console.log(`🧹  Cleaned up \`${bundleDirectory}\` directory.`);

  // Run both build scripts
  const runBuildScript = (directory) => {
    return new Promise(async (resolve, reject) => {
      let intervalId;
      let spinner = "\\";
      const startBuilding = () => {
        if (!process.stdout.isTTY) {
          console.log(`Building ${directory}...`);
          return;
        }

        let P = ["\\", "|", "/", "-"];
        intervalId = setInterval(() => {
          clearLine();
          spinner = P[P.indexOf(spinner) + 1] || P[0];
          process.stdout.write(
            `${spinner}   Building popup and content scripts...`
          );
        }, 250);
      };

      startBuilding();

      try {
        await runCommand(`pnpm --dir ./${directory} build`);
        clearInterval(intervalId);
        resolve();
      } catch (error) {
        clearInterval(intervalId);
        console.error(
          `Error running build script for ${directory}: ${error}`
        );
        reject(error);
      }
    });
  };

  await runBuildScript("popup");
  await runBuildScript("content-scripts");

  clearLine();
  console.log("🔥  Built popup and content scripts.");

  // Bundle popup Next.js export
  await copy("popup/out", `${bundleDirectory}`);
  console.log(`🚗  Moved export to bundle.`);

  // Bundle content-scripts
  await copy("content-scripts/dist", `${bundleDirectory}/dist`);
  console.log(`🚗  Moved content_scripts to bundle.`);

  // Bundle background.js
  await copyFile("background.js", `${bundleDirectory}/background.js`);
  console.log(`🚗  Moved background.js to bundle.`);

  // Bundle css
  await copy("css", `${bundleDirectory}/css`);
  console.log(`🚗  Moved css to bundle.`);

  // Bundle fonts
  await copy("fonts", `${bundleDirectory}/fonts`);
  console.log(`🚗  Moved fonts to bundle.`);

  // Bundle images
  await copy("images", `${bundleDirectory}/images`);
  console.log(`🚗  Moved images to bundle.`);

  // Create manifest
  await writeFile(
    `${bundleDirectory}/manifest.json`,
    Buffer.from(JSON.stringify(manifest, null, 2)),
    "utf8"
  );

  // Done.
  console.log(`📦  Bundled \`${bundleDirectory}\`.`);

  // Zip the directory
  zipper.sync
    .zip(`./${bundleDirectory}`)
    .compress()
    .save(`./bundle/${bundleDirectory.replace("bundle/", "")}.zip`);

  console.log(
    `🧬  Zipped \`${bundleDirectory}\` to \`bundle/${bundleDirectory.replace(
      "bundle/",
      ""
    )}.zip\`.`
  );
};

const bundleAll = async () => {
  await bundle(MANIFEST_CHROME, "bundle/chrome");
  await bundle(MANIFEST_FIREFOX, "bundle/firefox");
};

const generateSafariProjectCommand = `xcrun safari-web-extension-converter bundle/firefox --project-location bundle/safari --app-name 'Minimal Twitter' --bundle-identifier 'com.typefully.minimal-twitter'`;

// The first command currently ignores the full --bundle-identifier flag (it still take the company name), so a replace is required to make sure it matches our bundle identifier
const fixBundleIdentifierCommand = `find "bundle/safari/Minimal Twitter" \\( -name "*.swift" -or -name "*.pbxproj" \\) -type f -exec sed -i '' 's/com.typefully.Minimal-Twitter/com.typefully.minimal-twitter/g' {} +`;

const runTarget = async (browser, { strict = false } = {}) => {
  const normalized = (browser ?? "").trim().toLowerCase();

  switch (normalized) {
    case "chrome":
      await bundle(MANIFEST_CHROME, "bundle/chrome");
      break;

    case "firefox":
      await bundle(MANIFEST_FIREFOX, "bundle/firefox");
      break;

    case "safari": {
      await bundle(MANIFEST_FIREFOX, "bundle/firefox");

      let intervalId;
      let spinner = "\\";
      const startBuilding = () => {
        if (!process.stdout.isTTY) {
          console.log("Bundling Safari...");
          return;
        }

        let P = ["\\", "|", "/", "-"];
        intervalId = setInterval(() => {
          clearLine();
          spinner = P[P.indexOf(spinner) + 1] || P[0];
          process.stdout.write(`${spinner}   Bundling Safari...`);
        }, 250);
      };

      startBuilding();

      try {
        await runCommand(generateSafariProjectCommand, true);
        await runCommand(fixBundleIdentifierCommand, true);
      } finally {
        clearInterval(intervalId);
      }
      break;
    }

    case "all":
      await bundleAll();
      break;

    default:
      if (strict) {
        throw new Error(
          `Unknown bundle target "${browser}". Expected one of: All, Chrome, Firefox, Safari.`
        );
      }
      await bundleAll();
  }
};

const targetArg = process.argv[2];

if (targetArg) {
  runTarget(targetArg, { strict: true }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  let building = false;

  rl.question(
    "Which browser would you like to bundle for? [All / Chrome / Firefox / Safari] ",
    async (browser) => {
      building = true;
      try {
        await runTarget(browser);
      } catch (error) {
        console.error(error);
        process.exitCode = 1;
      } finally {
        building = false;
        rl.close();
      }
    }
  );

  rl.on("close", () => {
    if (!building) {
      process.exit(process.exitCode ?? 0);
    }
  });
}

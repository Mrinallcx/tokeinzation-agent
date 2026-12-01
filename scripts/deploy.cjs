const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");

async function main() {
  const Token = await hre.ethers.getContractFactory("AssetToken");
  const token = await Token.deploy();
  await token.waitForDeployment();

  const address = await token.getAddress();
  const network = await hre.ethers.provider.getNetwork();
  const record = {
    address,
    chainId: Number(network.chainId),
    network: hre.network.name,
    deployedAt: new Date().toISOString(),
  };

  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${hre.network.name}.json`),
    `${JSON.stringify(record, null, 2)}\n`
  );

  console.log("AssetToken deployed");
  console.log(JSON.stringify(record, null, 2));
  console.log(`\nSet CONTRACT_ADDRESS=${address} in your .env`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

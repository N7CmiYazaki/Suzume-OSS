if (
  !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
    process.env.SUZUME_D1_ID,
  ) ||
  /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(process.env.SUZUME_D1_ID)
) {
  throw Error(
    "Set SUZUME_D1_ID to the UUID of a dedicated suzume-console D1 database.",
  );
}

export default function Home() {
  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1rem", lineHeight: 1.6 }}>
      <h1>Claim Review Console</h1>
      <p>
        React State Complexity Gym - third project in the perf to UI to state trilogy.
        This app is the training ground for state modeling: which states are possible,
        who owns transitions, and how async chaos is contained.
      </p>
      <p>
        Open the <a href="/claims">claims console</a> to explore the workflow and async failure cases.
      </p>
    </main>
  );
}

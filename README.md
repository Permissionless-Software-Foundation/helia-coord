# helia-coord

A JavaScript npm library built on top of [Helia](https://github.com/ipfs/helia), the JS implementation of IPFS. It provides the following high-level features:

- **Subnets** - Helps IPFS nodes create an on-the-fly subnetwork, using pubsub channels.
- **Peer Discovery** - Allows new peers entering the subnetwork to find the other subnetwork peers.
- **E2EE** - Creates end-to-end encrypted (e2ee) communication channels between peers.
- **Censorship Resistance** - Allows automatic networking between peers, even if they are behind a firewall.
- **Payments** - Allows peers to easily pay one another in cryptocurrency for access to web services.

This library helps IPFS peers discover one another, coordinate around a common interest, and then stay connected around that interest. Its main sub-components are:

- [libp2p](https://libp2p.io/) pubsub channels (via [gossipsub](https://github.com/ChainSafe/js-libp2p-gossipsub)) for communication
- [Circuit Relays](https://docs.libp2p.io/concepts/nat/circuit-relay/) for censorship resistance and tunneling through firewalls
- [Bitcoin Cash](https://bitcoincash.org/) for end-to-end encryption and payments

helia-coord will automatically track peers, connect to them through circuit relays, and end-to-end encrypt all communication with each node. Interval timers continually maintain these connections, creating a self-healing mesh network. For more details, read the [dev-docs](./dev-docs).

Here are some use cases where IPFS node coordination is needed:

- e2e encrypted chat
- Circuit-relay as-a-service
- Creating CoinJoin transactions
- Decentralized exchange of currencies
- Compute-as-a-service
- Storage-as-a-service

The ultimate goal of this library is to be a building block for replacing conventional REST APIs. An IPFS-based API, in a fully distributed network like IPFS, must have sophisticated coordination in order to function properly. helia-coord is that coordination library. It is consumed by higher-level applications like [ipfs-service-provider](https://github.com/Permissionless-Software-Foundation/ipfs-service-provider).

## Install

Install the npm library:

```bash
npm install --save helia-coord
```

This library requires a peer dependency of [minimal-slp-wallet](https://www.npmjs.com/package/minimal-slp-wallet).

## Quick Start

helia-coord exports two things:

- **`IpfsCoord`** (default export) - The coordination library that wraps a Helia IPFS node.
- **`CreateHeliaNode`** (via `helia-coord/create-helia-node`) - A factory class for creating a properly configured Helia IPFS node.

### Example in a node.js app

Here is an example of adding helia-coord to your own node.js app:

```javascript
import SlpWallet from 'minimal-slp-wallet'
import IpfsCoord from 'helia-coord'
import CreateHeliaNode from 'helia-coord/create-helia-node'

async function start () {
  // Create an instance of the BCH wallet.
  const wallet = new SlpWallet()
  await wallet.walletInfoPromise

  // Create a Helia IPFS node.
  const createHeliaNode = new CreateHeliaNode()
  const ipfs = await createHeliaNode.start()

  // Pass the wallet and IPFS node to helia-coord when instantiating it.
  const ipfsCoord = new IpfsCoord({
    ipfs,
    wallet,
    type: 'node.js',
    debugLevel: 1
  })

  await ipfsCoord.start()
  console.log('IPFS and the coordination library is ready.')
}
start()
```

See [`examples/start-node.js`](./examples/start-node.js) for a working example.

## Configuration

When instantiating `IpfsCoord`, the following configuration properties can be passed to its constructor:

| Property | Required | Description |
|---|---|---|
| `ipfs` | Yes | An instance of a [Helia](https://github.com/ipfs/helia) IPFS node. |
| `wallet` | Yes | An instance of [minimal-slp-wallet](https://www.npmjs.com/package/minimal-slp-wallet). Used for BCH payments and generating encryption keys. |
| `type` | Yes | `'node.js'` or `'browser'` - the type of environment the app is running in. |
| `debugLevel` | No | Integer from 0-3. `0` = no debug output (default), `1` = status logs, `2` = verbose connection errors, `3` = everything. |
| `statusLog` | No | A function for handling status log messages. Defaults to `console.log`. |
| `privateLog` | No | A function for handling incoming e2e encrypted private messages from other peers. Defaults to `console.log`. |
| `nodeType` | No | `'embedded'` (default) or `'external'`. |
| `isCircuitRelay` | No | Boolean. Set to `true` if this node should act as a Circuit Relay. Defaults to `false`. |
| `circuitRelayInfo` | No | Object with additional info for circuit relay nodes (e.g. `{ ip4, tcpPort, crDomain }`). |
| `announceJsonLd` | No | A custom [JSON-LD](https://json-ld.org/) object for the node's announcement. Overrides the default. |
| `tcpPort` | No | TCP port number. Used for auto-detecting the node's public IPv4 and IPv6 multiaddrs. |
| `apiInfo` | No | A string (URL or IPFS hash) pointing to API documentation for the service this node provides. |

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `CONNECT_PREF` | `'cr'` | Connection preference announced to other peers. `'cr'` prefers circuit-relay connections, `'direct'` prefers direct ip4/ip6 connections. |
| `ANNOUNCE_MULTIADDRS` | _(unset)_ | Comma-delimited list of multiaddrs added to this node's announcement. Use it when the node's public address can not be auto-detected — behind a NAT, a firewall, or a proxy such as a wireguard tunnel. Entries without a `/p2p/` component get this node's peer ID appended. See [Announcing an address behind a proxy](#announcing-an-address-behind-a-proxy). |

When instantiating `CreateHeliaNode`, the following configuration properties can be passed:

| Property | Default | Description |
|---|---|---|
| `ipfsDir` | `'./.ipfsdata/ipfs'` | Directory for IPFS block and data stores. |
| `tcpPort` | `4001` | TCP port for libp2p to listen on. |
| `wsPort` | `4003` | WebSocket port for libp2p to listen on. |
| `isCircuitRelay` | `false` | Whether to enable the circuit relay server. |
| `bootstrapPeers` | PSF defaults | Array of multiaddr strings for bootstrap peer discovery. |
| `getSeed` | Random | An async function returning a seed string for the libp2p keychain. Provide this to get a persistent IPFS peer ID across restarts. |

### Dual-stack listening (IPv4 + IPv6)

`CreateHeliaNode` listens on both IP stacks. The listen list always contains the IPv4 entries
(`/ip4/127.0.0.1/tcp/0`, `/ip4/0.0.0.0/tcp/<tcpPort>`, `/ip4/0.0.0.0/tcp/<wsPort>/ws`); when the
host supports IPv6 — probed at startup by binding a throwaway socket to `::` — the wildcard
entries `/ip6/::/tcp/<tcpPort>` and `/ip6/::/tcp/<wsPort>/ws` are added in front of `/webrtc` and
`/p2p-circuit`. The probe never throws: on a host without IPv6 it simply fails and the node
listens IPv4-only, exactly as it did before.

Containerized deployments should enable IPv6 on the Docker network:

```yaml
networks:
  default:
    enable_ipv6: true
```

This matters for two reasons. (a) With IPv6 enabled the container has IPv6 egress, so the
`publicIpv6()` auto-detection described below can actually find an address to announce. (b) When
Docker publishes a port it runs a userland proxy that forwards inbound IPv6 connections to the
*container's* IPv6 address. If the app only listens on IPv4, those forwarded connections hit a
dead socket and inbound IPv6 dials get refused; listening on `::` gives Docker's proxy a live
listener to target.

Hosts that use SLAAC privacy extensions may prefer to disable temporary addresses (or pin the
stable address with `ANNOUNCE_MULTIADDRS`), because the auto-detected IPv6 address follows the
OS source-address selection and can rotate between announcements.

### Announcing an address behind a proxy

Auto-detection (`public-ip`) can only report an address that the host itself can see. A node
behind a NAT, a firewall, or a wireguard/proxy tunnel has no way to learn the address that peers
should dial, and `libp2p` can not see through the proxy either. That is why detection is
best-effort and why announcements may end up holding only `p2p-circuit` addresses.

Public IPv6 is auto-detected and announced on the same best-effort basis. The IPv4 and IPv6
lookups are independent, so a node behind an IPv4 NAT that still has a reachable public IPv6
address announces `/ip6/<addr>/tcp/<port>/p2p/<peerId>` instead of appearing relay-only. Peers
dial `/ip6/` announcements directly. Some hosts use rotating SLAAC temporary addresses, so
peers may briefly hold a stale address between the ~2-minute announcement refreshes.

`ANNOUNCE_MULTIADDRS` still adds or overrides operator-known addresses on top of whatever
auto-detection finds.

Set `ANNOUNCE_MULTIADDRS` to the addresses the operator knows are reachable:

```bash
export ANNOUNCE_MULTIADDRS="/ip4/192.236.235.173/tcp/4103/p2p/12D3KooWJEGkUM5wmYt83MsDPGQPEpqwcktCiksyH9GykjPmyGXh"
```

- Added to `thisNode.ipfsMultiaddrs` and to every announcement published on the coordination channel.
- Entries that omit `/p2p/` get this node's peer ID appended automatically.
- Duplicates of auto-detected addresses are ignored.
- A malformed entry throws at startup, so a typo fails immediately instead of publishing an
  address that no peer can dial.
- Unset or blank leaves behaviour untouched.

Note that this changes the *announcement*, not what `libp2p` advertises through identify. If a
peer needs the address outside the coordination channel, configure libp2p's
`addresses.announce` as well.

## Development Environment

Clone the repository and install dependencies:

```bash
git clone https://github.com/Permissionless-Software-Foundation/helia-coord
cd helia-coord
npm install
```

### Running Tests

This project uses [Mocha](https://mochajs.org/) for testing, [Chai](https://www.chaijs.com/) for assertions, [Sinon](https://sinonjs.org/) for mocks, and [nyc](https://github.com/istanbuljs/nyc) for code coverage.

Run the unit test suite:

```bash
npm test
```

This runs the linter ([Standard.js](https://standardjs.com/)) followed by the unit tests.

Generate a coverage report:

```bash
npm run coverage:report
```

### Running the Example App

The `examples/` directory contains a working example that starts a Helia IPFS node with helia-coord attached:

```bash
cd examples
node start-node.js
```

This will create a Helia IPFS node, connect to the PSF coordination network, discover peers, and begin announcing itself on the pubsub coordination channel. IPFS data is stored in `examples/.ipfsdata/`.

## Architecture

helia-coord follows the [Clean Architecture](https://troutsblog.com/blog/clean-architecture) design pattern, organized into four layers:

- **Entities** - Core business objects: `thisNode` (the local IPFS node), `peers` (other nodes on the subnet), `relays` (circuit relay nodes), and `pubsub` channels.
- **Use Cases** - Actions performed on entities: creating the node identity, managing peer connections, handling relay connections, and initializing pubsub.
- **Controllers** - Inputs to the system, primarily interval timers that periodically maintain connections, announce the node, and manage peer/relay state.
- **Adapters** - Interfaces to external systems: IPFS (Helia/libp2p), BCH (minimal-slp-wallet), encryption (Elliptic Curve), pubsub messaging, and a GitHub Gist adapter for discovering circuit relays.

After instantiation, the library exposes `useCases`, `controllers`, and `adapters` properties for programmatic access to its features.

## Further Reading

- [dev-docs/theory-of-operation.md](./dev-docs/theory-of-operation.md) - High-level overview of entities, pubsub channels, and interval timers.
- [dev-docs/usage-and-code.md](./dev-docs/usage-and-code.md) - Detailed specifications for the Clean Architecture layers.
- [Helia](https://github.com/ipfs/helia) - The JavaScript IPFS implementation that helia-coord wraps.
- [ipfs-service-provider](https://github.com/Permissionless-Software-Foundation/ipfs-service-provider) - A higher-level application that consumes helia-coord.
- [The Cash Stack](https://cashstack.info) - The full software stack that helia-coord is a part of.
- [PSFoundation.cash](https://PSFoundation.cash) - The Permissionless Software Foundation.

## License

[MIT](LICENSE.md)

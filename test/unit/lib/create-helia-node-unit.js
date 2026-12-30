/*
  Unit tests for lib/create-helia-node.js
*/

// Global npm libraries
import { assert } from 'chai'
import sinon from 'sinon'
import { EventEmitter } from 'events'

// Local libraries
import CreateHeliaNode from '../../../lib/create-helia-node.js'

describe('#create-helia-node.js', () => {
  let sandbox
  let uut // Unit Under Test

  beforeEach(() => {
    sandbox = sinon.createSandbox()

    uut = new CreateHeliaNode()
  })

  afterEach(() => sandbox.restore())

  describe('#constructor bootstrapPeers', () => {
    it('should use the default bootstrap peers when none are provided', () => {
      assert.deepEqual(uut.bootstrapPeers, [
        '/ip4/143.198.134.59/tcp/4101/p2p/12D3KooWHogx3RcyNiSuY6SzS8GxzTAqtDCYzy17yQ1StWaLvX9j',
        '/ip4/5.78.149.147/tcp/4101/p2p/12D3KooWDDrYph3KNxASGR5a4Bjw8thVTfK6MHiNCSz6GvygXwdR',
        '/ip4/192.236.235.173/tcp/4103/p2p/12D3KooWJEGkUM5wmYt83MsDPGQPEpqwcktCiksyH9GykjPmyGXh'
      ])
    })

    it('should allow localConfig.bootstrapPeers to override the defaults', () => {
      const customPeers = [
        '/ip4/127.0.0.1/tcp/4001/p2p/12D3KooWExamplePeerOne',
        '/ip4/127.0.0.1/tcp/4002/p2p/12D3KooWExamplePeerTwo'
      ]
      const customUut = new CreateHeliaNode({ bootstrapPeers: customPeers })

      assert.deepEqual(customUut.bootstrapPeers, customPeers)
      assert.notDeepEqual(customUut.bootstrapPeers, uut.bootstrapPeers)
    })
  })

  describe('#getListenAddresses', () => {
    it('should return the original IPv4-only list when IPv6 is not available', () => {
      const result = uut.getListenAddresses(4001, 4003, false)

      assert.deepEqual(result, [
        '/ip4/127.0.0.1/tcp/0',
        '/ip4/0.0.0.0/tcp/4001',
        '/ip4/0.0.0.0/tcp/4003/ws',
        '/webrtc',
        '/p2p-circuit'
      ])
    })

    it('should add IPv6 wildcard entries when IPv6 is available', () => {
      const result = uut.getListenAddresses(4001, 4003, true)

      // Original IPv4 entries are preserved.
      assert.includeMembers(result, [
        '/ip4/127.0.0.1/tcp/0',
        '/ip4/0.0.0.0/tcp/4001',
        '/ip4/0.0.0.0/tcp/4003/ws',
        '/webrtc',
        '/p2p-circuit'
      ])

      // IPv6 entries are added.
      assert.include(result, '/ip6/::/tcp/4001')
      assert.include(result, '/ip6/::/tcp/4003/ws')

      // Order is preserved: v4 first, then v6, then the non-IP entries.
      assert.deepEqual(result, [
        '/ip4/127.0.0.1/tcp/0',
        '/ip4/0.0.0.0/tcp/4001',
        '/ip4/0.0.0.0/tcp/4003/ws',
        '/ip6/::/tcp/4001',
        '/ip6/::/tcp/4003/ws',
        '/webrtc',
        '/p2p-circuit'
      ])
    })
  })

  describe('#isIpv6Available', () => {
    it('should resolve a boolean for the real host probe', async () => {
      const result = await uut.isIpv6Available()

      assert.isBoolean(result)
    })

    it('should resolve true and close the probe server when the listen succeeds', async () => {
      const fakeServer = new EventEmitter()
      fakeServer.close = sandbox.stub()
      fakeServer.listen = sandbox.stub().callsFake((port, host, cb) => cb())

      sandbox.stub(uut.net, 'createServer').returns(fakeServer)

      const result = await uut.isIpv6Available()

      assert.equal(result, true)
      assert.equal(fakeServer.listen.firstCall.args[1], '::')
      assert.isTrue(fakeServer.close.calledOnce)
    })

    it('should resolve false when the v6 listen emits an error', async () => {
      const fakeServer = new EventEmitter()
      fakeServer.close = sandbox.stub()
      fakeServer.listen = sandbox.stub().callsFake(() => {
        // Emit the error asynchronously, like a real server would.
        setImmediate(() => fakeServer.emit('error', new Error('EAFNOSUPPORT')))
      })

      sandbox.stub(uut.net, 'createServer').returns(fakeServer)

      const result = await uut.isIpv6Available()

      assert.equal(result, false)
      assert.isTrue(fakeServer.close.calledOnce)
    })

    it('should resolve false if creating the server throws', async () => {
      sandbox.stub(uut.net, 'createServer').throws(new Error('test error'))

      const result = await uut.isIpv6Available()

      assert.equal(result, false)
    })

    it('should resolve false if the listen call throws', async () => {
      const fakeServer = new EventEmitter()
      fakeServer.close = sandbox.stub()
      fakeServer.listen = sandbox.stub().throws(new Error('EINVAL'))

      sandbox.stub(uut.net, 'createServer').returns(fakeServer)

      const result = await uut.isIpv6Available()

      assert.equal(result, false)
    })
  })
})

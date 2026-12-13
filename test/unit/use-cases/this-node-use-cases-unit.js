/*
  Unit tests for the this-node use case.
*/

// npm libraries
import { assert } from 'chai'
import sinon from 'sinon'

// Local libraries
import ThisNodeUseCases from '../../../lib/use-cases/this-node-use-cases.js'
import AdapterMock from '../../mocks/adapter-mock.js'
// import mockData from '../../mocks/peers-mock.js'
// import UseCasesMock from '../../mocks/use-case-mocks.js'

const adapters = new AdapterMock()

describe('#thisNode-Use-Cases', () => {
  let uut
  let sandbox

  beforeEach(() => {
    // Restore the sandbox before each test.
    sandbox = sinon.createSandbox()

    uut = new ThisNodeUseCases({
      adapters,
      v1Relays: ['fake-addr']
    })

    // const useCases = new UseCasesMock()
    // uut.updateUseCases(useCases)
  })

  afterEach(() => sandbox.restore())

  describe('#constructor', () => {
    it('should throw an error if adapters is not included', () => {
      try {
        uut = new ThisNodeUseCases()

        assert.fail('Unexpected code path')
      } catch (err) {
        assert.include(
          err.message,
          'Must inject instance of adapters when instantiating thisNode Use Cases library.'
        )
      }
    })

    it('should instantiate the use cases library', () => {
      uut = new ThisNodeUseCases({
        adapters: {}
      })

      assert.property(uut, 'adapters')
    })
  })

  describe('#createSelf', () => {
    it('should create a thisNode entity', async () => {
      uut = new ThisNodeUseCases({ adapters, statusLog: {}, tcpPort: 4001 })

      // Mock dependencies
      sandbox.stub(uut, 'publicIp').resolves('123.456.789.10')
      sandbox.stub(uut, 'publicIpV6').resolves('2a01:4ff:f0:f76::1')

      const result = await uut.createSelf({ type: 'node.js' })
      // console.log('result: ', result)

      assert.property(result, 'ipfsId')
      assert.property(result, 'type')
    })

    it('should announce both public IPv4 and IPv6 multiaddrs', async () => {
      uut = new ThisNodeUseCases({ adapters: new AdapterMock(), tcpPort: 4001 })

      // Mock dependencies
      sandbox.stub(uut, 'publicIp').resolves('123.456.789.10')
      sandbox.stub(uut, 'publicIpV6').resolves('2a01:4ff:f0:f76::1')
      sandbox.stub(console, 'log')
      const warnStub = sandbox.stub(console, 'warn')

      const result = await uut.createSelf({ type: 'node.js' })

      assert.include(
        result.ipfsMultiaddrs,
        '/ip4/123.456.789.10/tcp/4001/p2p/fake-id'
      )
      assert.include(
        result.ipfsMultiaddrs,
        '/ip6/2a01:4ff:f0:f76::1/tcp/4001/p2p/fake-id'
      )
      assert.equal(warnStub.called, false)
    })

    it('should still announce IPv4 if public IPv6 detection fails', async () => {
      uut = new ThisNodeUseCases({ adapters: new AdapterMock(), tcpPort: 4001 })

      // Mock dependencies
      sandbox.stub(uut, 'publicIp').resolves('123.456.789.10')
      sandbox.stub(uut, 'publicIpV6').rejects(new Error('no IPv6 route'))
      sandbox.stub(console, 'log')
      const warnStub = sandbox.stub(console, 'warn')

      const result = await uut.createSelf({ type: 'node.js' })

      assert.include(
        result.ipfsMultiaddrs,
        '/ip4/123.456.789.10/tcp/4001/p2p/fake-id'
      )
      assert.equal(
        result.ipfsMultiaddrs.some(addr => addr.includes('/ip6/')),
        false
      )

      // The IPv6 warn path is taken, and mentions IPv6 explicitly.
      assert.equal(warnStub.calledOnce, true)
      assert.include(warnStub.args[0][0], 'IPv6')
    })

    it('should still announce IPv6 if public IPv4 detection fails', async () => {
      uut = new ThisNodeUseCases({ adapters: new AdapterMock(), tcpPort: 4001 })

      // Mock dependencies. A node behind an IPv4 NAT, but with a public IPv6
      // address, is the motivating case for independent detection.
      sandbox.stub(uut, 'publicIp').rejects(new Error('no public IPv4'))
      sandbox.stub(uut, 'publicIpV6').resolves('2a01:4ff:f0:f76::1')
      sandbox.stub(console, 'log')
      sandbox.stub(console, 'warn')

      const result = await uut.createSelf({ type: 'node.js' })

      assert.include(
        result.ipfsMultiaddrs,
        '/ip6/2a01:4ff:f0:f76::1/tcp/4001/p2p/fake-id'
      )
      assert.equal(
        result.ipfsMultiaddrs.some(addr => addr.includes('/ip4/') && addr.includes('4001')),
        false
      )
    })

    it('should skip IP auto-detection if tcpPort is not set', async () => {
      uut = new ThisNodeUseCases({ adapters: new AdapterMock() })

      // Mock dependencies
      const ip4Stub = sandbox.stub(uut, 'publicIp').resolves('123.456.789.10')
      const ip6Stub = sandbox.stub(uut, 'publicIpV6').resolves('2a01:4ff:f0:f76::1')

      await uut.createSelf({ type: 'node.js' })

      assert.equal(ip4Stub.called, false)
      assert.equal(ip6Stub.called, false)
    })
  })

  describe('#enforceBlacklist', () => {
    it('should disconnect from blacklisted peers', async () => {
      await uut.createSelf({ type: 'node.js' })

      // Set up test data
      uut.thisNode.blacklistPeers = ['testId']
      uut.thisNode.blacklistMultiaddrs = ['testId']

      const result = await uut.enforceBlacklist()

      assert.equal(result, true)
    })

    it('catch and throw an error', async () => {
      try {
        await uut.enforceBlacklist()

        assert.fail('Unexpected code path')
      } catch (err) {
        // console.log(err)
        assert.include(err.message, 'Cannot read')
      }
    })
  })

  describe('#enforceWhitelist', () => {
    it('should disconnect from non-ipfs-coord peers', async () => {
      await uut.createSelf({ type: 'node.js' })

      // Mock dependencies
      sandbox.stub(uut.adapters.ipfs, 'getPeers').resolves([{ peer: 'badId' }])
      const spy1 = sandbox
        .stub(uut.adapters.ipfs, 'disconnectFromPeer')
        .resolves()

      const result = await uut.enforceWhitelist()

      // Assert that the method completed.
      assert.equal(result, true)

      // Assert that disconnectFromPeer() was called.
      assert.equal(spy1.called, true)
    })

    it('should skip ipfs-coord peers', async () => {
      await uut.createSelf({ type: 'node.js' })
      uut.thisNode.peerData = [
        {
          from: 'goodId',
          data: {
            jsonLd: {
              name: 'good-name'
            }
          }
        }
      ]

      // Mock dependencies
      sandbox.stub(uut.adapters.ipfs, 'getPeers').resolves([{ peer: 'goodId' }])
      const spy1 = sandbox
        .stub(uut.adapters.ipfs, 'disconnectFromPeer')
        .resolves()

      const result = await uut.enforceWhitelist()

      // Assert that the method completed.
      assert.equal(result, true)

      // Assert that disconnectFromPeer() was not called.
      assert.equal(spy1.called, false)
    })

    it('should catch and throw errors', async () => {
      try {
        await uut.enforceWhitelist()

        assert.fail('Unexpected code path')
      } catch (err) {
        // console.log(err)
        assert.include(err.message, 'Cannot read')
      }
    })
  })
})

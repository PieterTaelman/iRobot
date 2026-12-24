using System.Text;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Irb.Core.UnitTests.TestHelpers;
using Shouldly;

namespace Irb.Core.UnitTests.Domain;

[TestClass]
public sealed class FirmwareReleaseTests
{
    [TestMethod]
    [DataRow("0.10.0", "0.9.1", true)]
    [DataRow("0.9.1", "0.9.1", false)]
    [DataRow("0.9.0", "0.9.1", false)]
    [DataRow("0.9.1", null, false)]
    [DataRow(null, "0.9.1", false)]
    [DataRow("0.9.1", "unknown", false)]
    public void IsNewer_ComparesNumbers(string? version, string? installed, bool expected) =>
        FirmwareRelease.IsNewer(version, installed).ShouldBe(expected);

    [TestMethod]
    public void Sign_KnownNonce_MatchesTheFirmware()
    {
        // Arrange
        var release = FirmwareTestData.CreateRelease("0.9.1");

        // Act
        var signature = release.Sign("nonce");

        // Assert
        var message = Encoding.UTF8.GetBytes("nonce" + release.Image.Sha256);
        signature.ShouldBe(Convert.ToHexStringLower(
            System.Security.Cryptography.HMACSHA256.HashData(
                Encoding.UTF8.GetBytes(FirmwareTestData.Password), message)));
    }

    [TestMethod]
    public void Create_OtherPasswordInImage_Throws() =>
        Should.Throw<DomainException>(() => FirmwareRelease.Create(
                "0.9.1", FirmwareTestData.CreateImageWithPassword(), "another-password-1"))
            .Message.ShouldContain("another update password");

    [TestMethod]
    public void Create_ShortPassword_Throws() =>
        Should.Throw<DomainException>(() =>
            FirmwareRelease.Create("0.9.1", FirmwareTestData.CreateImageWithPassword(), ""));

    [TestMethod]
    public void Create_NoVersion_Throws() =>
        Should.Throw<DomainException>(() =>
            FirmwareRelease.Create("", FirmwareTestData.CreateImageWithPassword(), FirmwareTestData.Password));
}

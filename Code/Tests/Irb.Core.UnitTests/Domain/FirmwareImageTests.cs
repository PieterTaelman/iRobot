using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;
using Irb.Core.UnitTests.TestHelpers;
using Shouldly;

namespace Irb.Core.UnitTests.Domain;

[TestClass]
public sealed class FirmwareImageTests
{
    [TestMethod]
    public void Create_ValidImage_KeepsContentAndHash()
    {
        // Arrange
        var bytes = FirmwareTestData.CreateImage();

        // Act
        var image = FirmwareImage.Create(bytes, FirmwareTestData.Hash(bytes));

        // Assert
        image.Content.ToArray().ShouldBe(bytes);
        image.Sha256.ShouldBe(FirmwareTestData.Hash(bytes));
    }

    [TestMethod]
    [DataRow(0, DisplayName = "No image header")]
    [DataRow(12, DisplayName = "Other chip")]
    [DataRow(32, DisplayName = "No app description, such as bootloader.bin")]
    public void Create_OtherFile_ThrowsDomainException(int changedByte)
    {
        // Arrange
        var bytes = FirmwareTestData.CreateImage();
        bytes[changedByte] ^= 0x05;

        // Act & Assert
        Should.Throw<DomainException>(() => FirmwareImage.Create(bytes, FirmwareTestData.Hash(bytes)))
            .Message.ShouldContain("firmware.bin");
    }

    [TestMethod]
    public void Create_ShortFile_ThrowsDomainException() =>
        Should.Throw<DomainException>(() => FirmwareImage.Create(new byte[] { 0xE9 }, "x"));

    [TestMethod]
    public void Create_WrongHash_ThrowsDomainException()
    {
        var bytes = FirmwareTestData.CreateImage();

        Should.Throw<DomainException>(() => FirmwareImage.Create(bytes, RobotTestData.ValidHash))
            .Message.ShouldContain("damaged");
    }

    [TestMethod]
    public void Create_TooBig_ThrowsDomainException()
    {
        var bytes = FirmwareTestData.CreateImage(FirmwareImage.MaxBytes + 1);

        Should.Throw<DomainException>(() => FirmwareImage.Create(bytes, FirmwareTestData.Hash(bytes)))
            .Message.ShouldContain("too big");
    }
}

namespace Irb.WebApi;

/// <summary>
/// Marker type so Mediator discovers SignalR notification handlers living in the WebApi assembly.
/// </summary>
public sealed class WebApiAssemblyMarker
{
    private WebApiAssemblyMarker()
    {
    }
}

using System.Text.Json.Serialization;
using Asp.Versioning;
using Irb.Core.Application;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Behaviors;
using Irb.Core.Infrastructure;
using Irb.WebApi;
using Irb.WebApi.ErrorHandling;
using Irb.WebApi.Gateway;
using Irb.WebApi.Realtime;
using Irb.WebApi.Security;
using Mediator;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);

// Mediator is registered here because its source generator runs in this (outermost) project.
builder.Services.AddMediator((MediatorOptions options) =>
{
    // Scoped, because handlers use scoped repositories and the DbContext.
    options.ServiceLifetime = ServiceLifetime.Scoped;
    options.Assemblies = [typeof(ApplicationAssemblyMarker), typeof(WebApiAssemblyMarker)];
    options.PipelineBehaviors = [typeof(LoggingBehavior<,>), typeof(ValidationBehavior<,>)];
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddSingleton<RobotGateway>();
builder.Services.AddSingleton<IRobotGateway>(sp => sp.GetRequiredService<RobotGateway>());
builder.Services.AddSingleton<IRobotFirmwareClient, RobotFirmwareClient>();

builder.Services
    .AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services
    .AddApiVersioning(options =>
    {
        options.DefaultApiVersion = new ApiVersion(1, 0);
        options.ReportApiVersions = true;
        // The version is always part of the URL (api/v1/...), so only read it from there.
        options.ApiVersionReader = new UrlSegmentApiVersionReader();
    })
    .AddMvc()
    .AddApiExplorer(options =>
    {
        options.GroupNameFormat = "'v'VVV";
        options.SubstituteApiVersionInUrl = true;
    })
    .AddOpenApi();

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddSignalR();

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins(allowedOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .AllowCredentials()));

var app = builder.Build();

// First in line, so the robot's port on the home network never serves the app, the API or the health checks.
app.UseMiddleware<RobotLanPortMiddleware>();

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().WithDocumentPerVersion();
    app.MapScalarApiReference();
}

app.UseHttpsRedirection();
app.UseCors();
app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(15) });

// In production the Angular build sits in wwwroot, so one container serves API and web app.
// The page names the files of its own version. A browser that keeps an old page asks for files that a release has removed
// and shows an empty screen, so it must check for a new page every time.
var webAppFiles = new StaticFileOptions
{
    OnPrepareResponse = file =>
    {
        if (file.File.Name == "index.html")
        {
            file.Context.Response.Headers.CacheControl = "no-cache";
        }
    },
};
app.UseStaticFiles(webAppFiles);

app.Map(RobotWebSocketEndpoint.Path, RobotWebSocketEndpoint.HandleAsync);
app.MapControllers();
app.MapHub<RobotHub>(RobotHub.Path);
app.MapDefaultEndpoints();

app.MapFallbackToFile("index.html", webAppFiles);

await app.RunAsync();

/// <summary>
/// Exposed so integration tests can start the API with WebApplicationFactory.
/// </summary>
public partial class Program;
